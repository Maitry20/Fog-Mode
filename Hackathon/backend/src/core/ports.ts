import type { Injection, Scenario, TripInput } from '../../../frontend/src/types';

export type { Injection, Scenario, TripInput };

/** Everything needed to rebuild a trip's state by replaying the engine. One DynamoDB item. */
export interface TripRecord {
  tripId: string;
  trip: TripInput;
  scenario: Scenario | null;
  runId: number; // starts at 1; bumps on subsequent start/restart so alert keys never collide across runs
  running: boolean;
  speed: number; // sim minutes per real minute (1, 10, 60)
  anchorRealMs: number; // wall clock (ms) when the sim clock was last pinned
  anchorClock: number; // sim minute at that moment
  injections: Injection[];
  emitted: string[]; // alert keys already handed to the bus
  createdAt: number;
  expiresAt: number; // DynamoDB TTL (epoch seconds)
}

export interface AlertDecided {
  tripId: string;
  key: string; // `${run}:e${n}` from AlertEvent.key
  type: string; // ALERT | RETRACT
  message: string;
  at: number;
  pMiss: number;
  rule: string;
  contact: string;
}

export interface DelayReported {
  tripId: string;
  leg: 1 | 2;
  delayMin: number;
}

export interface Store {
  getTrip(tripId: string): Promise<TripRecord | null>;
  putTrip(rec: TripRecord): Promise<void>;
  /** Set top-level fields. Never touches `injections` or `emitted`. */
  patchTrip(tripId: string, patch: Partial<Omit<TripRecord, 'tripId' | 'injections' | 'emitted'>>): Promise<void>;
  addInjection(tripId: string, inj: Injection): Promise<void>;
  addEmitted(tripId: string, keys: string[]): Promise<void>;
  listRunning(): Promise<TripRecord[]>;
  /** Record an alert as sent. Returns false if it was already recorded (so it is not sent twice). */
  claimAlert(a: AlertDecided): Promise<boolean>;
}

export interface Bus {
  delayReported(e: DelayReported): Promise<void>;
  alertsDecided(es: AlertDecided[]): Promise<void>;
}

export interface Notifier {
  send(a: AlertDecided): Promise<void>;
  /** One-time opt-in for an email contact (SNS sends a confirmation link). */
  ensureSubscribed(contact: string): Promise<void>;
}

export interface Clock {
  now(): number;
}

export interface LiveTrainStopDelay {
  stationCode: string;
  stationName: string;
  scheduledArrival?: string;
  scheduledDeparture?: string;
  delayArrival?: number;
  delayDeparture?: number;
  platform?: string;
}

export interface LiveTrainStatus {
  trainNo: string;
  trainName: string;
  isLive: boolean;
  status: string;
  lastUpdatedAt?: string;
  delayMin: number;
  previousHalt?: { stationCode: string; stationName: string };
  nextHalt?: { stationCode: string; stationName: string };
  currentLocation?: { stationCode: string; stationName: string; status: string; speedKmh?: number; delayMinutes?: number };
  route?: LiveTrainStopDelay[];
}

export interface LiveStationTrain {
  trainNo: string;
  trainName: string;
  type?: string;
  arrival?: string;
  departure?: string;
  platform?: string;
  delayMin: number;
  liveType?: string;
  expectedArrivalTime?: string;
  expectedDepartureTime?: string;
}

export interface LiveStationBoard {
  stationCode: string;
  stationName: string;
  count: number;
  trains: LiveStationTrain[];
}

export interface LiveSyncResult {
  synced: boolean;
  reason?: string;
  trainNo: string;
  leg1DelayMin: number | null;
  leg2DelayMin: number | null;
  leg1: LiveTrainStatus | null;
  leg2: LiveTrainStatus | null;
}

export interface LiveFeed {
  readonly enabled: boolean;
  readonly provider: 'railradar' | 'none';
  getTrainLive(trainNo: string): Promise<LiveTrainStatus | null>;
  getStationLive(stationCode: string): Promise<LiveStationBoard | null>;
}
