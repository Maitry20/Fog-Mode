import type { BacktestResult, BacktestRow, TripInput } from '../types';
import { DEFAULT_TRIP, stationById } from './data';
import { runToEnd } from './engine';
import { TH } from './model';
import type { Script } from './scenarios';

/** Small seeded PRNG so results are reproducible everywhere. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number) {
  const u = Math.max(1e-9, r());
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

interface Journey {
  fog: boolean;
  script: Script;
  made: boolean;
  arrivedAt: number;
}

/** One simulated journey: a drifting delay, patchy noisy reports (patchier in fog), a random platform change. */
function makeJourney(r: () => number, trip: TripInput): Journey {
  const pc = stationById(trip.stationId)!.platformChange;
  const schedArr = trip.leg1.schedArr;
  const start = schedArr - TH.watchStartMin;
  const fog = r() < 0.6;
  let d = r() * 8;
  const drift = (r() - 0.45) * (fog ? 0.5 : 0.3);
  const vol = fog ? 0.8 : 0.45;
  const path: number[] = [];
  let arrivedAt = start + 200;
  for (let k = 0; k < 200; k++) {
    if (k > 0) d = Math.max(0, d + drift + gauss(r) * vol);
    path[k] = d;
    if (start + k >= schedArr + d) {
      arrivedAt = start + k;
      break;
    }
  }
  const leg1: Script['leg1'] = [];
  let rt = start + 2 + Math.floor(r() * 8);
  while (rt < arrivedAt) {
    leg1.push({ at: rt, delayMin: Math.max(0, Math.round(path[rt - start] + gauss(r) * 0.8)) });
    rt += r() < (fog ? 0.35 : 0.2) ? 12 + Math.floor(r() * 20) : 2 + Math.floor(r() * 7);
  }
  const transfer = Math.max(1, pc.typical + gauss(r) * ((pc.max - pc.min) / 4));
  const made = arrivedAt + transfer <= trip.leg2.schedDep;
  return { fog, made, arrivedAt, script: { leg1, leg2: [], arriveDelay: arrivedAt - schedArr, actualTransfer: transfer, start } };
}

interface Tally {
  messages: number;
  flips: number;
  falseAlarms: number;
  unwarned: number;
  leads: number[];
}
const tally = (): Tally => ({ messages: 0, flips: 0, falseAlarms: 0, unwarned: 0, leads: [] });

function score(t: Tally, j: Journey, firstWarn: number | null, lead: number) {
  if (j.made && firstWarn != null) t.falseAlarms++;
  if (!j.made) {
    if (firstWarn == null || j.arrivedAt - firstWarn < lead) t.unwarned++;
    if (firstWarn != null) t.leads.push(j.arrivedAt - firstWarn);
  }
}

/**
 * Simulate `n` journeys and compare a naive rule (alert whenever the latest delay exceeds the slack,
 * message on every change) with the Fog Mode engine. Nothing here is hardcoded: same seed, same numbers.
 */
export function runBacktest(n = 1000, seed = 42, trip: TripInput = { ...DEFAULT_TRIP, leadTimeMin: TH.defaultLeadMin }): BacktestResult {
  const r = mulberry32(seed);
  const pc = stationById(trip.stationId)!.platformChange;
  const naive = tally();
  const fog = tally();
  let misses = 0;
  let fogDays = 0;

  for (let i = 0; i < n; i++) {
    const j = makeJourney(r, trip);
    if (!j.made) misses++;
    if (j.fog) fogDays++;

    // Naive: at risk whenever the latest reported delay eats the slack; a message on every flip.
    let atRisk = false;
    let first: number | null = null;
    let sent = 0;
    for (const rep of j.script.leg1) {
      const now = trip.leg1.schedArr + rep.delayMin + pc.typical > trip.leg2.schedDep;
      if (now !== atRisk) {
        naive.messages++;
        if (sent > 0) naive.flips++;
        sent++;
        if (now && first == null) first = rep.at;
        atRisk = now;
      }
    }
    score(naive, j, first, trip.leadTimeMin);

    // Fog Mode: the full engine, with Fog Mode on for fog-season days.
    const s = runToEnd({ ...trip, fogMode: j.fog }, j.script);
    fog.messages += s.alerts.length;
    let advice: 'risk' | 'safe' | null = null;
    for (const e of s.alerts) {
      const now = e.type === 'RETRACT' ? 'safe' : 'risk';
      if (advice != null && now !== advice) fog.flips++;
      advice = now;
    }
    score(fog, j, s.alerts.find((e) => e.type === 'ALERT')?.at ?? null, trip.leadTimeMin);
  }

  const made = n - misses;
  const row = (rule: string, t: Tally): BacktestRow => ({
    rule,
    falseAlarmRate: made ? t.falseAlarms / made : 0,
    missedConnectionRate: misses ? t.unwarned / misses : 0,
    alertsPerJourney: t.messages / n,
    mixedSignalsPerJourney: t.flips / n,
    avgLeadMin: t.leads.length ? t.leads.reduce((x, y) => x + y, 0) / t.leads.length : null,
  });

  return {
    journeys: n,
    seed,
    missRate: misses / n,
    fogShare: fogDays / n,
    leadTimeMin: trip.leadTimeMin,
    rows: [row('Naive: delay > slack', naive), row('Fog Mode', fog)],
  };
}
