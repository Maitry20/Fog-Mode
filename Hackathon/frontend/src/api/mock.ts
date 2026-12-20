import type { BacktestResult, BoardTrain, TrainInfo, ControlAction, Injection, Scenario, Station, TripInput, TripState } from '../types';
import { SPEEDS } from '../types';
import { ApiRequestError, DelayTracker, type DelayChange, type FogApi } from './client';
import { STATIONS } from '../sim/data';
import { replay, watchEnd, watchStart } from '../sim/engine';
import { isScenario } from '../sim/scenarios';
import { runBacktest } from '../sim/backtest';
import { validateTrip } from '../sim/validate';

/** Everything needed to rebuild a trip. Same shape the backend keeps in DynamoDB. */
export interface MockTrip {
  input: TripInput;
  scenario: Scenario | null;
  injections: Injection[];
  run: number;
  running: boolean;
  speed: number;
  /** Real time (ms) and sim minute when the clock was last anchored. */
  anchorReal: number;
  anchorClock: number;
}

const KEY = 'fogmode.mock.trips.v2';

/** Minimal storage interface so tests can run without a browser. */
export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * The backend, in the browser. Runs the shared engine with a sim clock at demo speed
 * (60x = one sim minute per real second). Trips persist in localStorage so a /trip/:id
 * link survives a reload in the same browser.
 */
export class MockApi implements FogApi {
  readonly mode = 'mock' as const;
  private trips = new Map<string, MockTrip>();
  private backtest: BacktestResult | null = null;
  private delays = new DelayTracker();

  constructor(
    private readonly now: () => number = () => Date.now(),
    private readonly store: KV | null = defaultStorage(),
  ) {
    try {
      const raw = this.store?.getItem(KEY);
      if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, MockTrip>)) this.trips.set(k, v);
    } catch {
      /* ignore corrupt storage */
    }
  }

  private save() {
    try {
      this.store?.setItem(KEY, JSON.stringify(Object.fromEntries([...this.trips].slice(-20))));
    } catch {
      /* storage full or blocked: keep going in memory */
    }
  }

  private get(id: string): MockTrip {
    const t = this.trips.get(id);
    if (!t) throw new ApiRequestError("We couldn't find that trip. It may have been created in another browser.", 404);
    return t;
  }

  private clock(t: MockTrip): number {
    const c = t.running ? t.anchorClock + Math.floor(((this.now() - t.anchorReal) / 60000) * t.speed) : t.anchorClock;
    return Math.min(c, watchEnd(t.input, t.scenario));
  }

  private anchor(t: MockTrip) {
    t.anchorClock = this.clock(t);
    t.anchorReal = this.now();
  }

  private state(id: string, t: MockTrip): TripState {
    const s = replay(t.input, t.scenario, t.injections, this.clock(t), { tripId: id, run: t.run, running: t.running, speed: t.speed });
    if (s.finished && t.running) {
      t.running = false;
      t.anchorClock = s.clock;
      this.save();
    }
    return s;
  }

  async getStations(): Promise<Station[]> {
    return STATIONS;
  }

  async createTrip(input: TripInput) {
    const err = validateTrip(input);
    if (err) throw new ApiRequestError(err.error, 400, err.field);
    const tripId = `t_${Math.random().toString(36).slice(2, 10)}`;
    const start = watchStart(input, null);
    this.trips.set(tripId, { input, scenario: null, injections: [], run: 1, running: false, speed: 10, anchorReal: this.now(), anchorClock: start });
    this.save();
    return { tripId };
  }

  async getState(tripId: string) {
    const s = this.state(tripId, this.get(tripId));
    this.delays.observe(s);
    return s;
  }

  async startSim(tripId: string, scenario: Scenario, speed: number) {
    const t = this.get(tripId);
    if (!isScenario(scenario)) throw new ApiRequestError('Unknown scenario.', 400, 'scenario');
    if (!(SPEEDS as readonly number[]).includes(speed)) throw new ApiRequestError('Speed must be 1, 10 or 60.', 400, 'speed');
    if (t.scenario) t.run += 1; // first start keeps run 1
    t.scenario = scenario;
    t.injections = [];
    t.speed = speed;
    t.running = true;
    t.anchorClock = watchStart(t.input, scenario);
    t.anchorReal = this.now();
    this.save();
  }

  async control(tripId: string, action: ControlAction, speed?: number) {
    const t = this.get(tripId);
    if (speed != null && !(SPEEDS as readonly number[]).includes(speed)) throw new ApiRequestError('Speed must be 1, 10 or 60.', 400, 'speed');
    this.anchor(t);
    if (speed) t.speed = speed;
    if (action === 'pause') t.running = false;
    if (action === 'resume') t.running = !this.state(tripId, t).finished;
    if (action === 'restart') {
      t.injections = [];
      t.run += 1;
      t.anchorClock = watchStart(t.input, t.scenario);
      t.running = true;
    }
    if (action === 'silence') t.injections.push({ kind: 'silence', at: t.anchorClock });
    this.save();
  }

  async reportDelay(tripId: string, leg: 1 | 2, change: DelayChange) {
    const t = this.get(tripId);
    this.anchor(t);
    const delayMin = this.delays.resolve(tripId, leg, change);
    t.injections.push({ kind: 'report', at: t.anchorClock, leg, delayMin });
    this.save();
    return delayMin;
  }

  async getBacktest() {
    this.backtest ??= runBacktest();
    return this.backtest;
  }

  // Real trains need the backend, because that is where the key lives.
  async hasLiveTrains() {
    return false;
  }
  async getBoard(): Promise<BoardTrain[]> {
    throw new ApiRequestError('Live trains need the Fog Mode server.', 503);
  }
  async getTrain(): Promise<TrainInfo> {
    throw new ApiRequestError('Live trains need the Fog Mode server.', 503);
  }
  async startLive(): Promise<void> {
    throw new ApiRequestError('Live trains need the Fog Mode server.', 503);
  }
}
