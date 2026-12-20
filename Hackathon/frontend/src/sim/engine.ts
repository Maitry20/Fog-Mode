import type { DelayReport, Injection, LogEntry, Minute, RiskLevel, Scenario, TripInput, TripState, Service, Why, AlertEvent, Backup } from '../types';
import { alertLine, assess, effectiveTransfer, TH, type Assessment } from './model';
import { decide, initMemory, RULE_TEXT, type Memory } from './rules';
import { pickNext, rankBackups, tripDecideBy } from './backups';
import { emptyScript, scriptFor, type Script } from './scenarios';
import { stationById } from './data';
import { fmt, pct } from './time';

export interface ReplayMeta {
  tripId?: string;
  run?: number;
  running?: boolean;
  speed?: number;
  /** Following real trains: the train has arrived only when the feed says so, and backups come from here. */
  services?: Service[];
}

/**
 * Rebuild a trip's state at `now` from its inputs. Deterministic: the same inputs
 * always give the same state. Replays the scripted feed plus any injections
 * (manual reports, feed silence) one sim minute at a time.
 */
export function replay(trip: TripInput, scenario: Scenario | null, injections: Injection[], now: Minute, meta: ReplayMeta = {}): TripState {
  const script = scenario ? scriptFor(scenario, trip) : emptyScript(trip);
  return simulate(trip, script, injections, now, { ...meta, scenario });
}

/** First minute of the watch for this trip and scenario. */
export const watchStart = (trip: TripInput, scenario: Scenario | null) => (scenario ? scriptFor(scenario, trip) : emptyScript(trip)).start;

/** Last minute the engine will ever step to (the trip is finished by then). */
export const watchEnd = (trip: TripInput, scenario: Scenario | null) => watchStart(trip, scenario) + 360;

export function simulate(
  trip: TripInput,
  script: Script,
  injections: Injection[],
  now: Minute,
  meta: ReplayMeta & { scenario?: Scenario | null } = {},
): TripState {
  const run = meta.run ?? 1;
  const real = !!meta.services;
  const station = stationById(trip.stationId);
  const stationName = station?.name ?? trip.leg1.to;
  const transfer = effectiveTransfer(station?.platformChange ?? { min: 5, typical: 8, max: 13 }, trip.traveller.needsExtraTime);
  const start = script.start;
  const until = Math.max(start, Math.min(Math.floor(now), start + 360));

  const manual = injections
    .filter((x): x is Extract<Injection, { kind: 'report' }> => x.kind === 'report')
    .map((x) => ({ ...x, at: Math.max(start, x.at) }))
    .sort((x, y) => x.at - y.at);
  const silences = injections.filter((x) => x.kind === 'silence').map((x) => Math.max(start, x.at));
  const firstManual1 = manual.find((x) => x.leg === 1)?.at ?? Infinity;
  /** Feed is silenced at `t` if, in the order things happened up to `t`, the last word was a silence rather than a manual leg 1 report. */
  const silentAt = (t: Minute) => {
    let silent = false;
    for (const x of injections) {
      if (Math.max(start, x.at) > t) continue;
      if (x.kind === 'silence') silent = true;
      else if (x.leg === 1) silent = false;
    }
    return silent;
  };

  const seen1: DelayReport[] = [];
  const seen2: DelayReport[] = [];
  const log: LogEntry[] = [];
  const alerts: AlertEvent[] = [];
  const history: TripState['riskHistory'] = [];
  let mem: Memory = initMemory();
  let a!: Assessment;
  let backups: Backup[] = [];
  let next: Backup | null = null;
  let decideBy = 0;
  let arrivedAt: Minute | null = null;
  let outcome: TripState['outcome'] = null;
  let clock = start;

  const label1 = trip.leg1.trainNo;
  const label2 = trip.leg2.trainNo;

  const evaluate = (t: Minute, reportArrived: boolean) => {
    a = assess({
      now: t,
      watchStart: start,
      schedArr1: trip.leg1.schedArr,
      schedDep2: trip.leg2.schedDep,
      reports1: seen1,
      reports2: seen2,
      transfer,
      fog: trip.fogMode,
    });
    backups = rankBackups(trip.leg2, a, meta.services);
    next = pickNext(backups);
    decideBy = tripDecideBy(a, trip.leadTimeMin, next);
    const res = decide(mem, a, {
      now: t,
      leadTimeMin: trip.leadTimeMin,
      reportArrived,
      next,
      decideBy,
      station: stationName,
      leg1Train: label1,
      leg2Dep: a.expectedDep2,
    });
    mem = res.mem;
    for (const d of res.out) {
      if (d.type === 'ALERT' || d.type === 'RETRACT') {
        alerts.push({ key: `${run}:e${alerts.length + 1}`, type: d.type, message: d.message, at: t, pMiss: a.pMiss, rule: d.rule! });
      }
      log.push({ at: t, type: d.type, message: d.message, rule: d.rule });
    }
    history.push({ t, p: a.pMiss, line: alertLine(a.expectedArr - t - trip.leadTimeMin) });
  };

  const take = (t: Minute) => {
    let got = false;
    const arrived = () => seen1[seen1.length - 1]?.arrived;
    const silent = silentAt(t);
    // Scripted feed. Dropped while silenced, and for leg 1 once someone reports by hand.
    for (const r of script.leg1) {
      if (r.at !== t || arrived() || silent || r.at > firstManual1) continue;
      seen1.push({ at: t, leg: 1, delayMin: r.delayMin, source: 'feed' });
      log.push({ at: t, type: 'REPORT', message: `Train ${label1} reported ${r.delayMin} min late.` });
      got = true;
    }
    for (const r of script.leg2) {
      if (r.at !== t || silent) continue;
      seen2.push({ at: t, leg: 2, delayMin: r.delayMin, source: 'feed' });
      log.push({ at: t, type: 'REPORT', message: `Train ${label2} departure reported ${r.delayMin} min late.` });
      got = true;
    }
    // Manual reports and silence.
    if (silences.includes(t)) {
      log.push({ at: t, type: 'INFO', message: 'Feed went silent (simulation).' });
    }
    for (const r of manual) {
      if (r.at !== t) continue;
      if (r.leg === 1 && arrived()) continue;
      const d = Math.max(0, Math.round(r.delayMin));
      if (r.live && r.leg === 1 && r.arrived) {
        seen1.push({ at: t, leg: 1, delayMin: d, source: 'feed', arrived: true });
        arrivedAt = Math.min(t, trip.leg1.schedArr + d);
        log.push({ at: t, type: 'REPORT', message: `Train ${label1} arrived at ${stationName}, ${d} min late.` });
        got = true;
        continue;
      }
      (r.leg === 1 ? seen1 : seen2).push({ at: t, leg: r.leg, delayMin: d, source: r.live ? 'feed' : 'manual' });
      log.push({ at: t, type: 'REPORT', message: `Train ${r.leg === 1 ? label1 : label2}${r.leg === 2 ? ' departure' : ''} reported ${d} min late${r.live ? '' : ' (manual)'}.` });
      got = true;
    }
    // In a simulation, arrival is always observed. With manual reports, the train arrives at the latest reported delay.
    if (!real && !arrived()) {
      const latestManual = [...manual].reverse().find((x) => x.leg === 1 && x.at <= t);
      const delay = latestManual && latestManual.at >= firstManual1 ? Math.max(0, Math.round(latestManual.delayMin)) : script.arriveDelay;
      if (t >= trip.leg1.schedArr + delay) {
        seen1.push({ at: t, leg: 1, delayMin: delay, source: latestManual ? 'manual' : 'feed', arrived: true });
        arrivedAt = t;
        log.push({ at: t, type: 'REPORT', message: `Train ${label1} arrived at ${stationName}, ${delay} min late.` });
        got = true;
      }
    }
    return got;
  };

  evaluate(start, take(start));
  for (let t = start + 1; t <= until && !outcome; t++) {
    clock = t;
    const got = take(t);
    // Replace the check at `t` (no-op on a fresh replay) and evaluate.
    evaluate(t, got);
    const dep2 = a.expectedDep2;
    const transferActual = script.actualTransfer ?? transfer.typical;
    if (arrivedAt != null && t >= Math.max(arrivedAt + transferActual, dep2) + 2) {
      const made = arrivedAt + transferActual <= dep2;
      outcome = { made, arrivedAt, dep2 };
      log.push({
        at: t,
        type: 'INFO',
        message: real
          ? `Arrived ${fmt(arrivedAt)}. The ${fmt(dep2)} has now left.`
          : made
          ? `Arrived ${fmt(arrivedAt)} and made the ${fmt(dep2)}.`
          : `Arrived ${fmt(arrivedAt)}. The ${fmt(dep2)} had left.${next ? ` Next: the ${fmt((next as Backup).dep)}.` : ''}`,
      });
    }
  }

  const alertActive = mem.state === 'ALERTED' || mem.state === 'MISSED';
  const line = alertLine(a.expectedArr - clock - trip.leadTimeMin);
  const level: RiskLevel =
    a.pMiss >= line || (alertActive && a.pMiss >= TH.watch) ? 'red' : a.pMiss >= TH.watch || alertActive ? 'amber' : 'green';
  const last1 = seen1[seen1.length - 1];
  // Before the first report, count from the start of the watch (the model itself already treats "no report" as uncertain).
  const updateAgeMin = a.arrived ? 0 : last1 ? Math.max(0, Math.round(a.age1)) : clock - start;

  return {
    tripId: meta.tripId ?? 'local',
    trip,
    run,
    clock,
    startClock: start,
    running: !!meta.running && !outcome,
    speed: meta.speed ?? 60,
    scenario: meta.scenario ?? null,
    finished: !!outcome,
    delayMin: a.delay1,
    leg2DelayMin: a.delay2,
    lastUpdateAt: last1?.at ?? null,
    updateAgeMin,
    stale: !a.arrived && updateAgeMin >= TH.staleMin,
    feedSilent: silentAt(clock) && !a.arrived,
    arrived: a.arrived,
    expectedArr: a.expectedArr,
    sigmaMin: a.sigma1,
    transfer,
    expectedDep2: a.expectedDep2,
    pMiss: a.pMiss,
    level,
    slackMin: a.slack,
    alertLine: line,
    alertActive,
    why: explain(trip, stationName, a, line, mem.lastRule),
    alerts,
    log,
    nextTrain: next,
    backups,
    decideBy,
    riskHistory: history,
    live: null,
    outcome,
  };
}

function explain(trip: TripInput, stationName: string, a: Assessment, line: number, rule: Why['rule']): Why {
  const lines: string[] = [];
  const t1 = `Train ${trip.leg1.trainNo}`;
  if (a.delay1 == null) lines.push(`No report yet for ${t1}. Assuming on time, with wide uncertainty.`);
  else if (a.arrived) lines.push(`${t1} arrived ${a.delay1} min late.`);
  else {
    const sm = Math.round(a.smoothed1);
    lines.push(`${t1} last reported ${a.delay1} min late, ${Math.round(a.age1)} min ago${sm !== a.delay1 ? ` (smoothed to ${sm} because reports are noisy)` : ''}.`);
    if (Math.abs(a.trend) >= 1) lines.push(`The delay is ${a.trend > 0 ? 'growing' : 'shrinking'}, so ${a.trend > 0 ? '+' : ''}${Math.round(a.trend)} min is projected.`);
    if (a.age1 >= TH.staleMin) lines.push(`No update for ${Math.round(a.age1)} min, so uncertainty is growing.`);
  }
  if (!a.arrived) lines.push(`Expected at ${stationName} ${fmt(a.expectedArr)}, give or take ${Math.max(1, Math.round(a.sigma1))} min.`);
  lines.push(
    `Platform change at ${stationName}: ${a.transfer.min}–${a.transfer.max} min, usually ${a.transfer.typical}${trip.traveller.needsExtraTime ? ' (with extra time)' : ''}.`,
  );
  lines.push(
    `Train ${trip.leg2.trainNo} leaves ${fmt(a.expectedDep2)}${a.delay2 ? ` (${a.delay2} min late)` : ''}. Slack ${Math.round(a.slack)} min.`,
  );
  lines.push(`Chance of missing it: ${pct(a.pMiss)}%. Alert line right now: ${pct(line)}%.`);
  if (trip.fogMode && !a.arrived) lines.push(`Fog Mode is on: arrival uncertainty widened ${TH.fogMult}×.`);
  if (rule) lines.push(`Latest decision: ${RULE_TEXT[rule]}.`);
  return {
    delayMin: a.delay1,
    modelDelayMin: a.smoothed1,
    trendMin: a.trend,
    updateAgeMin: Math.round(a.age1),
    expectedArr: a.expectedArr,
    sigmaMin: a.sigma1,
    transfer: a.transfer,
    expectedDep2: a.expectedDep2,
    slackMin: a.slack,
    pMiss: a.pMiss,
    alertLine: line,
    rule,
    lines,
  };
}

/** Run a script to the end (used by the backtest). */
export const runToEnd = (trip: TripInput, script: Script) => simulate(trip, script, [], script.start + 360);
