/**
 * Fog Mode contract, shared by the frontend and the backend Lambdas.
 *
 * Every time is an integer number of minutes since midnight on the sim clock
 * (06:30 = 390). Format as HH:MM only when displaying.
 */

/** Minutes since midnight on the sim clock. */
export type Minute = number;

/** Platform-change (transfer) time at an interchange, in minutes. */
export interface PlatformChange {
  /** Fastest realistic change: same or adjacent platform, no crowd. */
  min: number;
  /** What most travellers take. Used for slack. */
  typical: number;
  /** Slow case: far platform, stairs, crowds. */
  max: number;
}

/** An interchange station (sample data, not live railway data). */
export interface Station {
  /** Station code, e.g. "KOTA". */
  id: string;
  /** Display name, e.g. "Kota Jn". */
  name: string;
  /** Platform-change time range for an able traveller without luggage. */
  platformChange: PlatformChange;
  /** Short description of the change, e.g. "footbridge, 2 flights of stairs". */
  note: string;
}

/** One train journey between two stations. */
export interface Leg {
  /** Train number, e.g. "12903". */
  trainNo: string;
  /** Train name, e.g. "Golden Temple Mail". Optional, display only. */
  name?: string;
  /** Boarding station name. */
  from: string;
  /** Alighting station name. */
  to: string;
  /** Scheduled departure from `from`. */
  schedDep: Minute;
  /** Scheduled arrival at `to`. */
  schedArr: Minute;
}

/** About the traveller. */
export interface Traveller {
  /** Luggage, elderly, wheelchair, small children: widens platform-change time. */
  needsExtraTime: boolean;
}

/** What the traveller enters to watch a trip. Body of POST /trips. */
export interface TripInput {
  /** Train into the interchange. */
  leg1: Leg;
  /** Connecting train out of the interchange. */
  leg2: Leg;
  /** Interchange station id (Station.id). */
  stationId: string;
  traveller: Traveller;
  /** Fog season: widen arrival uncertainty because updates are patchy. */
  fogMode: boolean;
  /** How many minutes before arriving at the interchange the traveller wants to have decided. */
  leadTimeMin: number;
  /** Where alerts go: an email address, or a phone number with country code (+91...). */
  contact: string;
}

/** Scripted train feeds for the demo. */
export type Scenario = 'brief' | 'fog-gap' | 'flip-flop' | 'ontime';

/** Traffic light. Never shown on its own: always with an icon and a word. */
export type RiskLevel = 'green' | 'amber' | 'red';

/** A delay report from the feed or entered by hand. */
export interface DelayReport {
  /** When it was received. */
  at: Minute;
  /** 1 = the train into the interchange, 2 = the connecting train. */
  leg: 1 | 2;
  /** Minutes late. */
  delayMin: number;
  /** Scripted feed, or a manual report (POST /sim/{id}/report or the demo buttons). */
  source: 'feed' | 'manual';
  /** True when this report is the train arriving at the interchange. */
  arrived?: boolean;
}

/**
 * Something added to a running trip after it started. The backend stores these
 * in order and passes them to `replay`.
 */
export type Injection =
  /** A manual delay report: body of POST /sim/{id}/report, stamped with the sim minute it arrived. */
  | { kind: 'report'; at: Minute; leg: 1 | 2; delayMin: number; /** From the real train feed, not typed in. */ live?: boolean; /** Leg 1 is at the interchange. */ arrived?: boolean }
  /** The live feed goes quiet from this minute until the next manual report. */
  | { kind: 'silence'; at: Minute };

/** A message sent to the traveller. */
export interface AlertEvent {
  /** Stable, unique per event within a trip: "<run>:e<n>", e.g. "1:e3". The backend dedupes on it. */
  key: string;
  /** ALERT = warn or update the warning. RETRACT = "connection looks safe again". */
  type: 'ALERT' | 'RETRACT';
  /** The text the traveller receives. */
  message: string;
  /** Sim minute it was decided. */
  at: Minute;
  /** Risk of missing the connection at that moment, 0..1. */
  pMiss: number;
  /** Which rule fired (see RULE_TEXT in sim/rules.ts), e.g. "crossed-alert-line". */
  rule: RuleId;
}

/** Rules that can send or hold a message. */
export type RuleId =
  | 'crossed-alert-line'
  | 'rising-near-decision'
  | 'likely-missed'
  | 'risk-rose'
  | 'plan-b-changed'
  | 'back-in-play'
  | 'retract'
  | 'below-alert-line'
  | 'change-too-small'
  | 'cooldown'
  | 'waiting-to-retract';

/** A later train the traveller could switch to. */
export interface Backup {
  trainNo: string;
  name: string;
  /** Departs the interchange. */
  dep: Minute;
  /** Arrives at the traveller's destination. */
  arr: Minute;
  /** Destination name (same as leg2.to). */
  to: string;
  /** Share of days this service runs on time (sample data), 0..1. Null for real trains: not known. */
  reliability: number | null;
  /** Chance of reaching its platform in time, 0..1, given the current arrival estimate. */
  pCatch: number;
  /** Latest minute to act (head for it or book it) for this backup to still be catchable. Never later than `dep`. */
  decideBy: Minute;
}

/** One line in the trip's decision log. */
export interface LogEntry {
  /** Sim minute. */
  at: Minute;
  /** REPORT = feed or manual report; HOLD = decided not to message; STALE = feed went quiet; INFO = outcome. */
  type: 'REPORT' | 'HOLD' | 'STALE' | 'ALERT' | 'RETRACT' | 'INFO';
  message: string;
  /** Set for HOLD, ALERT and RETRACT. */
  rule?: RuleId;
}

/** The reasoning behind the current risk, for the "Why this alert?" panel. */
export interface Why {
  /** Latest reported delay of leg 1, minutes. Null before the first report. */
  delayMin: number | null;
  /** Delay used by the model after smoothing noisy reports. */
  modelDelayMin: number;
  /** Minutes added because the delay is trending (0 if no clear trend). */
  trendMin: number;
  /** Minutes since the last leg 1 report. */
  updateAgeMin: number;
  /** Expected arrival at the interchange. */
  expectedArr: Minute;
  /** Arrival uncertainty (1 standard deviation), minutes. Grows while the feed is quiet. */
  sigmaMin: number;
  /** Platform-change range used, after "I need extra time". */
  transfer: PlatformChange;
  /** Connecting train's expected departure. */
  expectedDep2: Minute;
  /** Same as TripState.slackMin. */
  slackMin: number;
  /** Same as TripState.pMiss. */
  pMiss: number;
  /** Risk needed to send an alert right now (falls as the decision point nears). */
  alertLine: number;
  /** Rule behind the latest decision (sent or held). Null before any decision. */
  rule: RuleId | null;
  /** Plain-English sentences, in order. */
  lines: string[];
}

/** Live state of a watched trip. Response of GET /trips/{id}/state. */
export interface TripState {
  tripId: string;
  /** What was entered. */
  trip: TripInput;
  /** Restart counter, starting at 1. Prefix of alert keys. */
  run: number;
  /** Current sim minute. */
  clock: Minute;
  /** Sim minute the watch started. */
  startClock: Minute;
  /** Is the sim clock moving? */
  running: boolean;
  /** Sim minutes per real minute (1, 10 or 60). */
  speed: number;
  /** Scripted feed in use. Null until a scenario is started. */
  scenario: Scenario | null;
  /** True once the connection has been made or missed. */
  finished: boolean;
  /** Latest known leg 1 delay, minutes. Null before the first report. */
  delayMin: number | null;
  /** Latest known leg 2 departure delay, minutes. Null if none reported. */
  leg2DelayMin: number | null;
  /** When the last leg 1 report arrived. Null before the first report. */
  lastUpdateAt: Minute | null;
  /** Minutes since the last leg 1 report (or since the watch started). */
  updateAgeMin: number;
  /** True when updates are old enough that uncertainty is growing. */
  stale: boolean;
  /** True while the feed is silenced in the demo. */
  feedSilent: boolean;
  /** Leg 1 has arrived at the interchange. */
  arrived: boolean;
  /** Expected arrival at the interchange. */
  expectedArr: Minute;
  /** Arrival uncertainty, minutes (1 standard deviation). */
  sigmaMin: number;
  /** Platform-change range in use. */
  transfer: PlatformChange;
  /** Connecting train's expected departure. */
  expectedDep2: Minute;
  /** Probability of missing the connection, 0..1. */
  pMiss: number;
  level: RiskLevel;
  /** Leg 2 departure minus (expected arrival + typical platform change). Negative = short. */
  slackMin: number;
  /** Risk needed to alert right now, 0..1. */
  alertLine: number;
  /** An alert is in force (sent and not yet retracted). */
  alertActive: boolean;
  why: Why;
  /** Messages sent, oldest first. */
  alerts: AlertEvent[];
  /** Everything that happened, oldest first: reports, holds, alerts. */
  log: LogEntry[];
  /** Best backup: earliest arrival among backups likely to be catchable. Null if none. */
  nextTrain: Backup | null;
  /** Later trains to the destination, ranked by arrival time, then reliability. */
  backups: Backup[];
  /** Latest minute the traveller must commit to a plan: the decision point, or the next train's decide-by if earlier. */
  decideBy: Minute;
  /** Risk per sim minute, for the sparkline. */
  riskHistory: { t: Minute; p: number; line: number }[];
  /** Set when this trip follows real trains. Null for simulated trips. */
  live: LiveFeed | null;
  /** Set when finished. */
  outcome: { made: boolean; arrivedAt: Minute; dep2: Minute } | null;
}

/** Where a live trip's reports come from. */
export interface LiveFeed {
  source: 'RailRadar';
  /** Sim minute of the last check. On a live trip the sim clock is the real time in India. */
  checkedAt: Minute;
  /** Something the traveller should know about the feed, e.g. "No live position for 12903 yet." */
  note: string | null;
}

/** A train that runs from the interchange to the destination. */
export interface Service {
  trainNo: string;
  name: string;
  dep: Minute;
  arr: Minute;
  /** Where it arrives, when that is another station in the same city. */
  to?: string;
  reliability: number | null;
}

export interface TrainStop {
  code: string;
  name: string;
  arr: Minute | null;
  dep: Minute | null;
}

/** A real train seen from one station. Response of GET /trains/{number}/at/{station}. */
export interface TrainInfo {
  trainNo: string;
  name: string;
  at: TrainStop;
  /** Stops before and after `at`, in order. */
  before: TrainStop[];
  after: TrainStop[];
  /** Minutes late at `at` (negative = early). Null when there is no live position. */
  delayMin: number | null;
}

/** One line of GET /stations/{station}/board: real trains in roughly the next 8 hours. */
export interface BoardTrain {
  trainNo: string;
  name: string;
  from: string;
  to: string;
  arr: Minute | null;
  dep: Minute | null;
  delayMin: number | null;
  departed: boolean;
}

/** One rule's backtest numbers. */
export interface BacktestRow {
  rule: string;
  /** Share of journeys that made the connection but got an alert anyway. */
  falseAlarmRate: number;
  /** Share of missed connections with no warning at least `leadTimeMin` before arrival. */
  missedConnectionRate: number;
  /** Messages sent per journey (alerts, updates and retractions). */
  alertsPerJourney: number;
  /** Times per journey the advice flipped (at risk -> safe -> at risk...). */
  mixedSignalsPerJourney: number;
  /** Mean minutes of warning before arrival, over missed connections that were warned. Null if none. */
  avgLeadMin: number | null;
}

/** Response of GET /backtest. */
export interface BacktestResult {
  journeys: number;
  seed: number;
  /** Share of simulated journeys that missed the connection. */
  missRate: number;
  /** Share run with Fog Mode on (fog-season days). */
  fogShare: number;
  leadTimeMin: number;
  /** [naive, fog mode] */
  rows: BacktestRow[];
}

/** Error body returned by the API with a 4xx/5xx status. */
export interface ApiError {
  /** Human-readable reason, safe to show. */
  error: string;
  /** Field that failed validation, if any. */
  field?: string;
}

/** Actions for POST /sim/{id}/control. */
export type ControlAction = 'pause' | 'resume' | 'restart' | 'silence';

/** Allowed sim speeds (sim minutes per real minute). */
export const SPEEDS = [1, 10, 60] as const;
