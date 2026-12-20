import type { BacktestResult, BoardTrain, TrainInfo, ControlAction, Scenario, Station, TripInput, TripState } from '../types';

/** A delay change from the demo buttons: relative to the latest known delay, or an absolute value. */
export type DelayChange = { delta: number } | { absolute: number };

export interface LiveTrainTelemetry {
  trainNo: string;
  trainName: string;
  isLive: boolean;
  status: string;
  lastUpdatedAt?: string;
  delayMin: number;
  previousHalt?: { stationCode: string; stationName: string };
  nextHalt?: { stationCode: string; stationName: string };
  currentLocation?: { stationCode: string; stationName: string; status: string; speedKmh?: number; delayMinutes?: number };
}

export interface LiveSyncResponse {
  synced: boolean;
  reason?: string;
  trainNo: string;
  leg1DelayMin: number | null;
  leg2DelayMin: number | null;
  leg1: LiveTrainTelemetry | null;
  leg2: LiveTrainTelemetry | null;
}

/** The one interface the UI talks to. Two implementations: mock (in the browser) and live (HTTP). */
export interface FogApi {
  readonly mode: 'mock' | 'live';
  getStations(): Promise<Station[]>;
  createTrip(input: TripInput): Promise<{ tripId: string }>;
  getState(tripId: string): Promise<TripState>;
  startSim(tripId: string, scenario: Scenario, speed: number): Promise<void>;
  control(tripId: string, action: ControlAction, speed?: number): Promise<void>;
  /** Sends an absolute delay. Returns the value sent. */
  reportDelay(tripId: string, leg: 1 | 2, change: DelayChange): Promise<number>;
  getBacktest(): Promise<BacktestResult>;
  /** Can this backend follow real trains? */
  hasLiveTrains(): Promise<boolean>;
  getBoard(stationId: string): Promise<BoardTrain[]>;
  getTrain(trainNo: string, stationId: string): Promise<TrainInfo>;
  startLive(tripId: string): Promise<void>;
  syncLive?(tripId: string): Promise<LiveSyncResponse>;
}

/** Error with a message that is safe to show. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number, // 0 = network
    readonly field?: string,
  ) {
    super(message);
  }
}

/**
 * Resolves "+4" against the latest delay the UI knows about, including values sent
 * but not yet reflected in a state poll, so quick repeated clicks add up.
 */
export class DelayTracker {
  private known = new Map<string, number>();
  private pending = new Map<string, { value: number; until: number }>();

  observe(s: TripState) {
    this.known.set(`${s.tripId}:1`, s.delayMin ?? 0);
    this.known.set(`${s.tripId}:2`, s.leg2DelayMin ?? 0);
  }

  resolve(tripId: string, leg: 1 | 2, change: DelayChange): number {
    const k = `${tripId}:${leg}`;
    const p = this.pending.get(k);
    const base = p && Date.now() < p.until ? p.value : (this.known.get(k) ?? 0);
    const value = Math.max(0, Math.min(300, Math.round('delta' in change ? base + change.delta : change.absolute)));
    this.pending.set(k, { value, until: Date.now() + 3000 });
    return value;
  }
}

export const ENV_MODE: 'mock' | 'live' = import.meta.env.VITE_API_MODE === 'live' ? 'live' : 'mock';
export const API_BASE: string = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');
