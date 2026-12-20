import type { DelayReport, Minute, PlatformChange } from '../types';
import { clamp } from './time';

/**
 * Every tuning constant in one place. Shared by the browser and the Lambdas.
 * Fitted with the backtest on seeds 7 and 8, with the four demo scenarios as
 * constraints. The backtest page reports seed 42, which was not used for fitting.
 */
export const TH = {
  // --- thresholds (risk of missing, 0..1)
  /** Quiet below this: green. */
  watch: 0.3,
  /** Alert line while the decision point is far off. */
  alertFar: 0.65,
  /** Alert line at the decision point (arrival minus lead time). */
  alertNear: 0.5,
  /** The line slides from far to near over this many minutes before the decision point. */
  alertWindowMin: 30,
  /**
   * "Rising and the last moment to act is near": alert from `watch` if risk is rising within this many
   * minutes of the decision point. Off by default: the sliding alert line already gets lower as the
   * decision point nears. Turning it on (0 or 5) cut unwarned misses by ~3 points but added ~4 points
   * of false alarms in the backtest.
   */
  urgentWindowMin: -Infinity,
  /** At or above: "you'll likely miss it, take X". */
  missed: 0.92,

  // --- re-alert hysteresis
  /** Retract once risk stays below this... */
  retract: 0.25,
  /** ...for this many checks in a row. */
  retractStreak: 2,
  /** Minimum meaningful change: re-alert only if risk rose this much since the last alert. */
  bigChange: 0.25,
  /** Minutes between messages unless it gets much worse. */
  cooldownMin: 10,

  // --- staleness and uncertainty (minutes)
  /** Feed counts as stale after this many minutes without a report. */
  staleMin: 10,
  /** Staleness growth rate: extra arrival σ per minute since the last report. */
  sigStale: 0.35,
  /** σ floor. */
  sigBase: 1.5,
  /** Extra σ per minute still to travel. */
  sigToGo: 0.05,
  /** σ that grows with √(minutes to go), like a random walk. */
  sigWalk: 0.5,
  /** Fog Mode multiplies arrival σ by this. */
  fogMult: 1.5,
  /** "I need extra time" multiplies platform-change times: [min, typical, max]. */
  extraTime: [1.25, 1.5, 1.75] as const,

  // --- delay estimate
  /** Weight of the newest feed report in the smoothed delay. Manual reports are taken as exact. */
  ewma: 0.85,
  /** How much of a clear delay trend to project forward. */
  trendWeight: 0.5,
  /** Feed reports used to estimate the trend; all must move the same way. */
  trendReports: 3,

  // --- plans
  /** Default lead time. */
  defaultLeadMin: 10,
  /** Minutes to book or find the platform of a backup. Part of each backup's decide-by. */
  actMin: 5,
  /** A backup counts as catchable at this probability. */
  catchable: 0.85,
  /** The watch starts this many minutes before leg 1 is due. */
  watchStartMin: 50,
};

/** Risk needed to alert, given minutes left before the traveller must decide. */
export function alertLine(timeToDecision: number): number {
  const f = clamp(timeToDecision / TH.alertWindowMin, 0, 1);
  return TH.alertNear + (TH.alertFar - TH.alertNear) * f;
}

function erf(x: number): number {
  const sg = Math.sign(x);
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return sg * y;
}

/** Standard normal CDF. */
export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/** Platform change after "I need extra time". */
export function effectiveTransfer(pc: PlatformChange, needsExtraTime: boolean): PlatformChange {
  if (!needsExtraTime) return { ...pc };
  const [a, b, c] = TH.extraTime;
  return { min: Math.round(pc.min * a), typical: Math.round(pc.typical * b), max: Math.round(pc.max * c) };
}

/** Spread of the platform change: the min..max range covers about ±2σ. */
export const transferSd = (pc: PlatformChange) => Math.max(0.5, (pc.max - pc.min) / 4);

/** Smoothed delay: feed reports are noisy, so blend them; a manual report resets to its value. */
export function smoothDelay(reports: DelayReport[]): number | null {
  if (!reports.length) return null;
  let sm = reports[0].delayMin;
  for (let i = 1; i < reports.length; i++) {
    const r = reports[i];
    sm = r.source === 'manual' || r.arrived ? r.delayMin : (1 - TH.ewma) * sm + TH.ewma * r.delayMin;
  }
  return sm;
}

/** Least-squares slope (minutes of delay per minute) over the last few feed reports, if they all move the same way. */
export function trendSlope(reports: DelayReport[]): number {
  const r = reports.filter((x) => x.source === 'feed').slice(-TH.trendReports);
  if (r.length < 3) return 0;
  const diffs = r.slice(1).map((x, i) => x.delayMin - r[i].delayMin);
  if (!diffs.every((d) => d > 0) && !diffs.every((d) => d < 0)) return 0;
  const mx = r.reduce((a, x) => a + x.at, 0) / r.length;
  const my = r.reduce((a, x) => a + x.delayMin, 0) / r.length;
  let num = 0;
  let den = 0;
  for (const x of r) {
    num += (x.at - mx) * (x.delayMin - my);
    den += (x.at - mx) ** 2;
  }
  return den ? num / den : 0;
}

export interface AssessInput {
  now: Minute;
  watchStart: Minute;
  schedArr1: Minute;
  schedDep2: Minute;
  /** Leg 1 reports seen so far, oldest first. */
  reports1: DelayReport[];
  /** Leg 2 reports seen so far. */
  reports2: DelayReport[];
  transfer: PlatformChange;
  fog: boolean;
}

export interface Assessment {
  delay1: number | null;
  smoothed1: number;
  trend: number;
  age1: number;
  arrived: boolean;
  expectedArr: Minute;
  sigma1: number;
  delay2: number | null;
  expectedDep2: Minute;
  sigma2: number;
  transfer: PlatformChange;
  transferSd: number;
  slack: number;
  sd: number;
  pMiss: number;
}

/**
 * Risk of missing the connection.
 * expected arrival = scheduled arrival + latest known delay (smoothed, plus any clear trend)
 * slack = leg 2 departure - (expected arrival + typical platform change)
 * pMiss = P(arrival + platform change > leg 2 departure) under a normal distribution.
 * Arrival σ grows with the age of the last report: silence makes it more cautious, never less.
 */
export function assess(i: AssessInput): Assessment {
  const last = i.reports1[i.reports1.length - 1];
  const arrived = !!last?.arrived;
  const smoothed1 = arrived ? last.delayMin : (smoothDelay(i.reports1) ?? 0);
  // No report yet counts as already stale.
  const age1 = last ? i.now - last.at : i.now - i.watchStart + TH.staleMin;
  let trend = 0;
  if (!arrived && last) {
    trend = clamp(trendSlope(i.reports1) * Math.min(age1 + 5, 15) * TH.trendWeight, -5, 10);
  }
  const expectedArr = i.schedArr1 + smoothed1 + trend;

  let sigma1 = 0.3;
  if (!arrived) {
    const toGo = Math.max(0, expectedArr - i.now);
    sigma1 = (i.fog ? TH.fogMult : 1) * Math.hypot(TH.sigBase + TH.sigToGo * toGo, TH.sigWalk * Math.sqrt(toGo), TH.sigStale * age1);
  }

  const last2 = i.reports2[i.reports2.length - 1];
  const delay2 = last2 ? last2.delayMin : null;
  const expectedDep2 = i.schedDep2 + (delay2 ?? 0);
  const sigma2 = last2 ? Math.min(3, 0.8 + 0.08 * (i.now - last2.at)) : 0.6;

  const tSd = transferSd(i.transfer);
  const slack = expectedDep2 - expectedArr - i.transfer.typical;
  const sd = Math.sqrt(sigma1 ** 2 + tSd ** 2 + sigma2 ** 2);
  const pMiss = normCdf(-slack / sd);

  return {
    delay1: last ? last.delayMin : null,
    smoothed1,
    trend,
    age1,
    arrived,
    expectedArr,
    sigma1,
    delay2,
    expectedDep2,
    sigma2,
    transfer: i.transfer,
    transferSd: tSd,
    slack,
    sd,
    pMiss,
  };
}

/** Chance of reaching a departure at `dep` from the interchange. */
export const catchProb = (a: Assessment, dep: Minute) =>
  normCdf((dep - a.expectedArr - a.transfer.typical) / Math.hypot(a.sigma1, a.transferSd));
