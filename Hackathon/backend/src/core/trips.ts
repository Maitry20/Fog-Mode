// Trip service: the backend half of the API contract (frontend/API_CONTRACT.md).
// The risk model, alert rules and simulated feed are the same code the frontend's mock runs
// (frontend/src/sim), so live and mock modes always agree.
import { SPEEDS, type BacktestResult, type ControlAction, type Scenario, type Station, type TripInput, type TripState } from '../../../frontend/src/types';
import { replay, watchEnd, watchStart } from '../../../frontend/src/sim/engine';
import { isScenario } from '../../../frontend/src/sim/scenarios';
import { STATIONS } from '../../../frontend/src/sim/data';
import { runBacktest } from '../../../frontend/src/sim/backtest';
import { isEmail, isPhone, validateTrip } from '../../../frontend/src/sim/validate';
import type { Bus, Clock, DelayReported, Injection, LiveFeed, LiveStationBoard, LiveSyncResult, LiveTrainStatus, Notifier, Store, TripRecord } from './ports';

export { isEmail, isPhone };

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

export interface Deps {
  store: Store;
  bus: Bus;
  notifier: Notifier;
  clock: Clock;
  liveFeed?: LiveFeed;
}

const TTL_SEC = 24 * 3600;

/** Sim minute "now" for a trip, from its anchor and speed, capped at watchEnd. */
export function currentClock(rec: TripRecord, nowMs: number): number {
  const raw = rec.running
    ? rec.anchorClock + Math.floor(((nowMs - rec.anchorRealMs) / 60000) * rec.speed)
    : rec.anchorClock;
  return Math.min(raw, watchEnd(rec.trip, rec.scenario));
}

export class TripService {
  constructor(private d: Deps) {}

  listStations(): Station[] {
    return STATIONS;
  }

  backtest(): BacktestResult {
    return runBacktest();
  }

  liveStatus(): { enabled: boolean; provider: 'railradar' | 'none' } {
    return {
      enabled: Boolean(this.d.liveFeed?.enabled),
      provider: this.d.liveFeed?.provider ?? 'none',
    };
  }

  async getLiveTrain(trainNo: string): Promise<LiveTrainStatus> {
    if (!this.d.liveFeed?.enabled) {
      throw new HttpError(503, 'Live train feed (RailRadar) is not configured on this server.');
    }
    let live: LiveTrainStatus | null;
    try {
      live = await this.d.liveFeed.getTrainLive(trainNo);
    } catch (e) {
      throw new HttpError(502, e instanceof Error ? e.message : 'Failed to fetch live train status.');
    }
    if (!live) throw new HttpError(404, `No live running data found for train ${trainNo}.`);
    return live;
  }

  async getLiveStation(stationCode: string): Promise<LiveStationBoard> {
    if (!this.d.liveFeed?.enabled) {
      throw new HttpError(503, 'Live train feed (RailRadar) is not configured on this server.');
    }
    let board: LiveStationBoard | null;
    try {
      board = await this.d.liveFeed.getStationLive(stationCode);
    } catch (e) {
      throw new HttpError(502, e instanceof Error ? e.message : 'Failed to fetch live station board.');
    }
    if (!board) throw new HttpError(404, `No live station data found for ${stationCode}.`);
    return board;
  }

  /** Poll live Indian Railways status (RailRadar) for the trip's trains and push delays onto EventBridge. */
  async syncLive(tripId: string): Promise<LiveSyncResult> {
    const rec = await this.load(tripId);
    if (!this.d.liveFeed?.enabled) {
      throw new HttpError(503, 'Live train feed (RailRadar) is not configured on this server.');
    }
    let leg1: LiveTrainStatus | null;
    try {
      leg1 = await this.d.liveFeed.getTrainLive(rec.trip.leg1.trainNo);
    } catch (e) {
      throw new HttpError(502, e instanceof Error ? e.message : 'Failed to fetch live train status.');
    }
    const leg2 = await this.d.liveFeed.getTrainLive(rec.trip.leg2.trainNo).catch(() => null);

    const stopDelay1 = leg1?.route?.find((r) => r.stationCode.toUpperCase() === rec.trip.stationId.toUpperCase());
    const leg1DelayMin = leg1
      ? Math.max(0, Math.min(600, Math.round(stopDelay1?.delayArrival ?? stopDelay1?.delayDeparture ?? leg1.delayMin)))
      : null;

    const stopDelay2 = leg2?.route?.find((r) => r.stationCode.toUpperCase() === rec.trip.stationId.toUpperCase());
    const leg2DelayMin = leg2
      ? Math.max(0, Math.min(600, Math.round(stopDelay2?.delayDeparture ?? stopDelay2?.delayArrival ?? leg2.delayMin)))
      : null;

    if (!leg1 || leg1DelayMin === null) {
      return {
        synced: false,
        reason: `No active live run found right now for train ${rec.trip.leg1.trainNo}.`,
        trainNo: rec.trip.leg1.trainNo,
        leg1DelayMin: null,
        leg2DelayMin,
        leg1: null,
        leg2,
      };
    }

    await this.d.bus.delayReported({ tripId, leg: 1, delayMin: leg1DelayMin });
    if (leg2?.isLive && leg2DelayMin !== null) {
      await this.d.bus.delayReported({ tripId, leg: 2, delayMin: leg2DelayMin });
    }

    return {
      synced: true,
      trainNo: rec.trip.leg1.trainNo,
      leg1DelayMin,
      leg2DelayMin,
      leg1,
      leg2,
    };
  }

  async createTrip(body: unknown): Promise<{ tripId: string }> {
    const err = validateTrip(body as Partial<TripInput>);
    if (err) throw new HttpError(400, err.error, err.field);

    const input = body as TripInput;
    const trip: TripInput = {
      ...input,
      contact: (input.contact ?? '').trim().slice(0, 120),
    };
    const tripId = `t_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const now = this.d.clock.now();
    const start = watchStart(trip, null);

    await this.d.store.putTrip({
      tripId,
      trip,
      scenario: null,
      runId: 1,
      running: false,
      speed: 10,
      anchorRealMs: now,
      anchorClock: start,
      injections: [],
      emitted: [],
      createdAt: now,
      expiresAt: Math.floor(now / 1000) + TTL_SEC,
    });

    if (trip.contact && isEmail(trip.contact)) {
      // Best effort: a failed subscribe must not block trip creation.
      await this.d.notifier.ensureSubscribed(trip.contact).catch((e) => console.warn('subscribe failed', e));
    }
    return { tripId };
  }

  private async load(tripId: string): Promise<TripRecord> {
    const rec = await this.d.store.getTrip(tripId);
    if (!rec) throw new HttpError(404, `Unknown trip ${tripId}`);
    return rec;
  }

  /**
   * Bring a trip up to the current sim minute: replay the engine, hand any newly decided alerts to the
   * bus (EventBridge -> notifier -> SNS), and stop the clock when the journey is over.
   * Called by GET /trips/{id}/state and by the once-a-minute scheduler, so alerts go out even with no UI open.
   */
  async advance(rec: TripRecord): Promise<TripState> {
    const now = this.d.clock.now();
    const clock = currentClock(rec, now);
    const state = replay(rec.trip, rec.scenario, rec.injections, clock, {
      tripId: rec.tripId,
      run: rec.runId,
      running: rec.running,
      speed: rec.speed,
    });

    const seen = new Set(rec.emitted);
    const fresh = state.alerts
      .filter((e) => !seen.has(e.key))
      .map((e) => ({
        tripId: rec.tripId,
        key: e.key,
        type: e.type,
        message: e.message,
        at: e.at,
        pMiss: e.pMiss,
        rule: e.rule,
        contact: rec.trip.contact,
      }));

    if (fresh.length > 0) {
      await this.d.bus.alertsDecided(fresh);
      await this.d.store.addEmitted(
        rec.tripId,
        fresh.map((f) => f.key),
      );
    }

    if (state.finished && rec.running) {
      await this.d.store.patchTrip(rec.tripId, {
        running: false,
        anchorClock: state.clock,
        anchorRealMs: now,
      });
    }

    return state;
  }

  async getState(tripId: string): Promise<TripState> {
    return this.advance(await this.load(tripId));
  }

  async startSim(tripId: string, body: { scenario?: unknown; speed?: unknown }) {
    const rec = await this.load(tripId);
    if (!isScenario(body?.scenario)) {
      throw new HttpError(400, 'Unknown scenario.', 'scenario');
    }
    const scenario: Scenario = body.scenario;
    const speed = this.parseSpeed(body?.speed, rec.speed);
    const now = this.d.clock.now();
    const runId = rec.scenario ? rec.runId + 1 : rec.runId;
    const start = watchStart(rec.trip, scenario);

    await this.d.store.putTrip({
      ...rec,
      scenario,
      runId,
      running: true,
      speed,
      anchorRealMs: now,
      anchorClock: start,
      injections: [],
      emitted: [],
    });
  }

  async control(tripId: string, body: { action?: unknown; speed?: unknown }) {
    const rec = await this.load(tripId);
    const now = this.d.clock.now();
    const speed = this.parseSpeed(body?.speed, rec.speed);
    const clockNow = currentClock(rec, now);
    const action = body?.action as ControlAction | undefined;

    switch (action) {
      case 'pause':
        await this.d.store.patchTrip(tripId, { running: false, speed, anchorClock: clockNow, anchorRealMs: now });
        return;
      case 'resume': {
        const finished = replay(rec.trip, rec.scenario, rec.injections, clockNow, {
          tripId,
          run: rec.runId,
          running: rec.running,
          speed,
        }).finished;
        await this.d.store.patchTrip(tripId, { running: !finished, speed, anchorClock: clockNow, anchorRealMs: now });
        return;
      }
      case 'restart': {
        const start = watchStart(rec.trip, rec.scenario);
        await this.d.store.putTrip({
          ...rec,
          runId: rec.runId + 1,
          running: true,
          speed,
          anchorRealMs: now,
          anchorClock: start,
          injections: [],
          emitted: [],
        });
        return;
      }
      case 'silence': {
        await this.d.store.patchTrip(tripId, { speed, anchorClock: clockNow, anchorRealMs: now });
        await this.d.store.addInjection(tripId, { kind: 'silence', at: clockNow });
        return;
      }
      default:
        throw new HttpError(400, 'action must be pause, resume, restart or silence', 'action');
    }
  }

  /** POST /sim/{id}/report: publish to the bus like any other feed. The ingest Lambda stores it. */
  async report(tripId: string, body: { leg?: unknown; delayMin?: unknown }) {
    await this.load(tripId);
    const leg = body?.leg === 2 ? 2 : body?.leg === 1 ? 1 : null;
    const delayMin = Number(body?.delayMin);
    if (!leg || !Number.isFinite(delayMin) || delayMin < 0 || delayMin > 600) {
      throw new HttpError(400, 'Body must be { leg: 1 | 2, delayMin: number }');
    }
    await this.d.bus.delayReported({ tripId, leg, delayMin: Math.round(delayMin) });
  }

  /** EventBridge "DelayReported" -> stored on the trip at the current sim minute. */
  async ingest(e: DelayReported) {
    const rec = await this.d.store.getTrip(e.tripId);
    if (!rec) return;
    const inj: Injection = {
      kind: 'report',
      at: currentClock(rec, this.d.clock.now()),
      leg: e.leg,
      delayMin: e.delayMin,
    };
    await this.d.store.addInjection(e.tripId, inj);
  }

  /** EventBridge "AlertDecided" -> de-dupe in DynamoDB -> SNS. */
  async notify(a: Parameters<Notifier['send']>[0]) {
    if (!(await this.d.store.claimAlert(a))) return false;
    await this.d.notifier.send(a);
    return true;
  }

  /** EventBridge Scheduler, once a minute. */
  async tick() {
    const running = await this.d.store.listRunning();
    const results = await Promise.allSettled(running.map((r) => this.advance(r)));
    const failed = results.filter((r) => r.status === 'rejected');
    for (const f of failed) console.error('advance failed', (f as PromiseRejectedResult).reason);
    return { advanced: running.length, failed: failed.length };
  }

  private parseSpeed(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null) return fallback;
    if (typeof raw !== 'number' || !(SPEEDS as readonly number[]).includes(raw)) {
      throw new HttpError(400, 'Speed must be 1, 10 or 60.', 'speed');
    }
    return raw;
  }
}
