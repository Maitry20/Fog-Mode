import type { Backup, Leg, Minute, Service } from '../types';
import { catchProb, TH, type Assessment } from './model';
import { servicesBetween } from './data';

/**
 * Later trains from the interchange to the traveller's destination, from the sample timetable
 * or, on a live trip, from `services` (the real timetable).
 * decideBy = latest minute to act for that train to still be catchable:
 * its departure, minus the slow platform change, minus a few minutes to book or find the platform.
 * Ranked by arrival time at the destination, then reliability.
 */
export function rankBackups(leg2: Leg, a: Assessment, services: Service[] = servicesBetween(leg2.from, leg2.to)): Backup[] {
  return services
    .filter((s) => s.trainNo !== leg2.trainNo && s.dep > leg2.schedDep)
    .map((s) => ({
      trainNo: s.trainNo,
      name: s.name,
      dep: s.dep,
      arr: s.arr,
      to: ('to' in s && s.to) || leg2.to,
      reliability: s.reliability,
      pCatch: catchProb(a, s.dep),
      decideBy: Math.min(s.dep, s.dep - a.transfer.max - TH.actMin),
    }))
    .sort((x, y) => x.arr - y.arr || (y.reliability ?? 0) - (x.reliability ?? 0));
}

/** Earliest-arriving backup that is likely catchable; failing that, the one most likely to be caught. */
export function pickNext(backups: Backup[]): Backup | null {
  if (!backups.length) return null;
  return backups.find((b) => b.pCatch >= TH.catchable) ?? [...backups].sort((x, y) => y.pCatch - x.pCatch)[0];
}

/** When the traveller must commit: the decision point for this connection, or the next train's decide-by if that comes first. */
export function tripDecideBy(a: Assessment, leadTimeMin: number, next: Backup | null): Minute {
  const point = Math.round(a.expectedArr - leadTimeMin);
  return next ? Math.min(point, next.decideBy) : point;
}
