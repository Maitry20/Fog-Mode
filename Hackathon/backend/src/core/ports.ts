import type { BoardTrain, Injection, Scenario, Service, TrainInfo, TripInput } from '../../../frontend/src/types';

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
  live?: LiveTrip | null; // set when the trip follows real trains
  emitted: string[]; // alert keys already handed to the bus
  createdAt: number;
  expiresAt: number; // DynamoDB TTL (epoch seconds)
}

/** What a trip needs to follow real trains. */
export interface LiveTrip {
  day: number; // IST calendar day (days since epoch) that minute 0 belongs to
  day2: number; // IST day the connecting train leaves
  services: Service[]; // real later trains to the destination
  nextCheckMs: number;
  checkedAt: number; // trip minute of the last check
  stamp1: string | null; // "last updated" of the newest report used, so one report is never counted twice
  stamp2: string | null;
  arrived: boolean;
  note: string | null;
}

/** One dated run of a real train, seen from one station. */
export interface TrainRun extends TrainInfo {
  live: boolean; // a real position, not the timetable
  cancelled: boolean; // or diverted away from this station
  arrMs: number | null; // scheduled
  depMs: number | null;
  arrDelay: number | null;
  depDelay: number | null;
  arrived: boolean;
  departed: boolean;
  stamp: string | null;
}

export interface TrainFeed {
  /** The run that is at `station` on IST day `day`; without it, the run under way now. */
  run(trainNo: string, station: string, day?: number): Promise<TrainRun>;
  board(station: string): Promise<BoardTrain[]>;
  between(from: string, to: string, day: number): Promise<Service[]>;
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
  stationName?: string;
  delayMin?: number | null;
  decideBy?: number;
  leg1?: { trainNo: string; name?: string; from: string; to: string; schedArr: number };
  leg2?: { trainNo: string; name?: string; from: string; to: string; schedDep: number };
  nextTrain?: { trainNo: string; name: string; dep: number; arr: number; to: string } | null;
}

export interface DelayReported {
  tripId: string;
  leg: 1 | 2;
  delayMin: number;
  live?: boolean; // from the real train feed
  arrived?: boolean;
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
