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
