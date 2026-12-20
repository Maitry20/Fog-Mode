// Trip service: the backend half of the API contract (frontend/API_CONTRACT.md).
// The risk model, alert rules and simulated feed are the same code the frontend's mock runs
// (frontend/src/sim), so live and mock modes always agree.
import { SPEEDS, type BacktestResult, type ControlAction, type Scenario, type Station, type BoardTrain, type TrainInfo, type TripInput, type TripState } from '../../../frontend/src/types';
import { replay, watchEnd, watchStart } from '../../../frontend/src/sim/engine';
import { isScenario } from '../../../frontend/src/sim/scenarios';
import { STATIONS, stationById } from '../../../frontend/src/sim/data';
import { runBacktest } from '../../../frontend/src/sim/backtest';
import { isEmail, isPhone, validateTrip } from '../../../frontend/src/sim/validate';
import type { Bus, Clock, DelayReported, Injection, LiveFeed, LiveStationBoard, LiveSyncResult, LiveTrainStatus, LiveTrip, Notifier, Store, TrainFeed, TrainRun, TripRecord } from './ports';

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
  /** Real trains. Missing when no RailRadar key is set: everything else still works. */
  trains?: TrainFeed | null;
  liveFeed?: LiveFeed;
}

const TTL_SEC = 24 * 3600;

export const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;
/** IST calendar day as days since epoch. */
export const istDay = (ms: number) => Math.floor((ms + IST_MS) / DAY_MS);
export const istMidnight = (day: number) => day * DAY_MS - IST_MS;
const minuteIn = (ms: number, day: number) => Math.round((ms - istMidnight(day)) / 60000);

/** Minutes between checks of a real train: often near the interchange, rarely while it is far away. */
const CHECK_MIN = 5;
const CHECK_FAR_MIN = 15;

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
    if (rec.live) throw new HttpError(400, 'This trip already follows both real trains.');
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
    const rawContact = (input.contact ?? '').trim().slice(0, 120);
    const trip: TripInput = {
      ...input,
      contact: isEmail(rawContact) ? rawContact.toLowerCase() : rawContact,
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
      services: rec.live?.services,
    });
    if (rec.live) state.live = { source: 'RailRadar', checkedAt: rec.live.checkedAt, note: rec.live.note };

    const stationName = STATIONS.find((s) => s.id === rec.trip.stationId)?.name ?? rec.trip.leg1.to;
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
        contact: isEmail(rec.trip.contact) ? rec.trip.contact.toLowerCase() : rec.trip.contact,
        stationName,
        delayMin: state.delayMin,
        decideBy: state.decideBy,
        leg1: {
          trainNo: rec.trip.leg1.trainNo,
          name: rec.trip.leg1.name,
          from: rec.trip.leg1.from,
          to: rec.trip.leg1.to,
          schedArr: rec.trip.leg1.schedArr,
        },
        leg2: {
          trainNo: rec.trip.leg2.trainNo,
          name: rec.trip.leg2.name,
          from: rec.trip.leg2.from,
          to: rec.trip.leg2.to,
          schedDep: rec.trip.leg2.schedDep,
        },
        nextTrain: state.nextTrain
          ? {
              trainNo: state.nextTrain.trainNo,
              name: state.nextTrain.name,
              dep: state.nextTrain.dep,
              arr: state.nextTrain.arr,
              to: state.nextTrain.to,
            }
          : null,
      }));

    if (fresh.length > 0) {
      await this.d.bus.alertsDecided(fresh);
      await this.d.store.addEmitted(
        rec.tripId,
        fresh.map((f) => f.key),
      );
    }

    // A real train can vanish from the feed; don't watch it for ever.
    const givenUp = !!rec.live && clock >= watchEnd(rec.trip, null);
    if ((state.finished || givenUp) && rec.running) {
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
      live: null,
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
    this.simulatedOnly(rec);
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
    this.simulatedOnly(await this.load(tripId));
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
      ...(e.live ? { live: true } : {}),
      ...(e.arrived ? { arrived: true } : {}),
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
    const results = await Promise.allSettled(running.map(async (r) => this.advance(await this.checkTrains(r))));
    const failed = results.filter((r) => r.status === 'rejected');
    for (const f of failed) console.error('advance failed', (f as PromiseRejectedResult).reason);
    return { advanced: running.length, failed: failed.length };
  }

  // ---------- real trains ----------

  get hasTrains() {
    return !!this.d.trains;
  }

  private feed(): TrainFeed {
    if (!this.d.trains) throw new HttpError(503, "Live trains aren't set up on this server.");
    return this.d.trains;
  }

  private simulatedOnly(rec: TripRecord) {
    if (rec.live) throw new HttpError(400, 'This trip follows real trains, so it has no demo controls.');
  }

  async trainAt(trainNo: string, station: string): Promise<TrainInfo> {
    if (!/^\d{5}$/.test(trainNo)) throw new HttpError(400, 'Indian train numbers have 5 digits, e.g. 12951.');
    this.known(station);
    const { name, at, before, after, delayMin, trainNo: no } = await this.nearestRun(trainNo, station);
    return { trainNo: no, name, at, before, after, delayMin };
  }

  /**
   * The run a traveller means by "12345" at this station. Long routes take days, so the feed's own pick
   * (often the train that left its origin today) may only get here tomorrow.
   */
  private async nearestRun(trainNo: string, station: string): Promise<TrainRun> {
    const feed = this.feed();
    const today = istDay(this.d.clock.now());
    const pick = await feed.run(trainNo, station);
    const day = istDay((pick.arrMs ?? pick.depMs)!);
    if (day === today || (day < today && !pick.departed)) return pick;
    const todays = await feed.run(trainNo, station, today).catch((e) => {
      if (e instanceof HttpError && e.status < 500) return null; // it doesn't run today
      throw e;
    });
    return todays && (day < today || !todays.departed) ? todays : pick;
  }

  async board(station: string): Promise<BoardTrain[]> {
    this.known(station);
    return this.feed().board(station);
  }

  private known(station: string) {
    if (!stationById(station)) throw new HttpError(404, 'Pick a station from the list.', 'stationId');
  }

  /** POST /live/{id}/start: follow the two real trains, on the real clock. */
  async startLive(tripId: string) {
    const feed = this.feed();
    const rec = await this.load(tripId);
    const { stationId, leg1, leg2 } = rec.trip;
    const station = stationById(stationId)!;
    const now = this.d.clock.now();

    const a = await this.nearestRun(leg1.trainNo, stationId);
    if (a.arrMs == null) throw new HttpError(400, `${a.trainNo} starts at ${station.name}, so it can't bring you there.`, 'leg1.trainNo');
    const day = istDay(a.arrMs!);
    const day2 = day + (leg2.schedDep >= 1440 ? 1 : 0);
    const b = await feed.run(leg2.trainNo, stationId, day2);
    if (b.depMs == null) throw new HttpError(400, `${b.trainNo} ends at ${station.name}. Pick a train that goes on from there.`, 'leg2.trainNo');
    for (const r of [a, b]) if (r.cancelled) throw new HttpError(409, `${r.trainNo} ${r.name} is cancelled or diverted that day.`);

    const dest = b.after.find((s) => s.name === leg2.to) ?? b.after[b.after.length - 1];
    const trip: TripInput = {
      ...rec.trip,
      leg1: { ...leg1, name: a.name, schedArr: minuteIn(a.arrMs!, day) },
      leg2: { ...leg2, to: dest.name, name: b.name, schedDep: minuteIn(b.depMs, day) },
    };
    const bad = validateTrip(trip);
    if (bad) throw new HttpError(400, bad.error, bad.field);
    if (b.departed || now > b.depMs + Math.max(0, b.depDelay ?? 0) * 60000) {
      throw new HttpError(409, `${b.trainNo} has already left ${station.name} today. Pick a later connection.`, 'leg2.trainNo');
    }

    // In the evening, the next train out may be tomorrow morning's.
    const days = trip.leg2.schedDep % 1440 >= 18 * 60 ? [day2, day2 + 1] : [day2];
    const services = (await Promise.all(days.map(async (d) => (await feed.between(stationId, dest.code, d)).map((s) => ({ ...s, dep: s.dep + (d - day) * 1440, arr: s.arr + (d - day) * 1440 })))))
      .flat()
      .filter((s) => s.trainNo !== b.trainNo && s.dep > trip.leg2.schedDep && s.dep < trip.leg2.schedDep + 12 * 60)
      .sort((x, y) => x.arr - y.arr)
      .slice(0, 6);

    const live: LiveTrip = { day, day2, services, nextCheckMs: 0, checkedAt: 0, stamp1: null, stamp2: null, arrived: false, note: null };
    const next: TripRecord = {
      ...rec,
      trip,
      scenario: null,
      runId: rec.live || rec.scenario ? rec.runId + 1 : rec.runId,
      running: true,
      speed: 1,
      anchorRealMs: now,
      anchorClock: Math.floor((now - istMidnight(day)) / 60000),
      injections: [],
      emitted: [],
      live,
      expiresAt: Math.floor(Math.max(now, istMidnight(day) + trip.leg2.schedDep * 60000) / 1000) + TTL_SEC,
    };
    await this.d.store.putTrip(next);
    await this.take(next, a, b);
  }

  /** If it is time, ask where the real trains are and publish what changed, like any other feed. */
  private async checkTrains(rec: TripRecord): Promise<TripRecord> {
    const now = this.d.clock.now();
    if (!rec.live || !this.d.trains || now < rec.live.nextCheckMs) return rec;
    // Claim this check first, so overlapping ticks don't spend two requests.
    const claimed = { ...rec.live, nextCheckMs: now + CHECK_MIN * 60000 };
    await this.d.store.patchTrip(rec.tripId, { live: claimed });
    const { leg1, leg2, stationId } = rec.trip;
    const [a, b] = await Promise.all([
      rec.live.arrived ? null : this.d.trains.run(leg1.trainNo, stationId, rec.live.day).catch(() => null),
      this.d.trains.run(leg2.trainNo, stationId, rec.live.day2).catch(() => null),
    ]);
    await this.take({ ...rec, live: claimed }, a, b);
    return this.load(rec.tripId);
  }

  private async take(rec: TripRecord, a: TrainRun | null, b: TrainRun | null) {
    const now = this.d.clock.now();
    const live: LiveTrip = { ...rec.live!, checkedAt: currentClock(rec, now) };
    const { leg1, leg2 } = rec.trip;
    const late = (d: number) => Math.min(600, Math.max(0, Math.round(d)));

    if (a?.live && a.arrDelay != null && (a.arrived || a.stamp !== live.stamp1)) {
      live.stamp1 = a.stamp;
      live.arrived = a.arrived;
      await this.d.bus.delayReported({ tripId: rec.tripId, leg: 1, delayMin: late(a.arrDelay), live: true, ...(a.arrived ? { arrived: true } : {}) });
    }
    if (b?.live && b.depDelay != null && b.stamp !== live.stamp2) {
      live.stamp2 = b.stamp;
      await this.d.bus.delayReported({ tripId: rec.tripId, leg: 2, delayMin: late(b.depDelay), live: true });
    }

    live.note = a?.cancelled
      ? `${leg1.trainNo} is now shown as cancelled or diverted. Check at the station.`
      : b?.cancelled
        ? `${leg2.trainNo} is now shown as cancelled or diverted. Check at the station.`
        : !live.arrived && !a
          ? "The live train service didn't answer. We'll try again in a few minutes."
          : !live.arrived && !a?.live
            ? `No live position for ${leg1.trainNo} yet, so we're going by the timetable and being cautious.`
            : null;

    const eta = rec.trip.leg1.schedArr + (a?.arrDelay ?? 0);
    const far = !live.arrived && eta - live.checkedAt > 60;
    // Nothing to learn before the watch starts.
    const startMs = istMidnight(live.day) + watchStart(rec.trip, null) * 60000;
    live.nextCheckMs = Math.max(now + (far ? CHECK_FAR_MIN : CHECK_MIN) * 60000, startMs);
    await this.d.store.patchTrip(rec.tripId, { live });
  }

  private parseSpeed(raw: unknown, fallback: number): number {
    if (raw === undefined || raw === null) return fallback;
    if (typeof raw !== 'number' || !(SPEEDS as readonly number[]).includes(raw)) {
      throw new HttpError(400, 'Speed must be 1, 10 or 60.', 'speed');
    }
    return raw;
  }
}
