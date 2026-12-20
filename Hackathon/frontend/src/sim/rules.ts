import type { Backup, Minute, RuleId } from '../types';
import { alertLine, TH, type Assessment } from './model';
import { fmt, pct } from './time';

/** What each rule means, in plain words. */
export const RULE_TEXT: Record<RuleId, string> = {
  'crossed-alert-line': 'Risk crossed the alert line',
  'rising-near-decision': 'Risk is rising and the last moment to act is near',
  'likely-missed': 'Connection is very likely missed',
  'risk-rose': 'Risk rose a lot since the last alert',
  'plan-b-changed': 'The best backup train changed',
  'back-in-play': 'The original connection is possible again',
  retract: 'Risk fell back below the quiet threshold and stayed there',
  'below-alert-line': 'Risk is up, but below the alert line while there is time to wait',
  'change-too-small': 'Change too small to message again',
  cooldown: 'Too soon after the last message',
  'waiting-to-retract': 'Risk is easing; waiting for it to hold before retracting',
};

export type AlertState = 'QUIET' | 'ALERTED' | 'MISSED' | 'RETRACTED';

export interface Memory {
  state: AlertState;
  lastSentAt: Minute | null;
  lastSentP: number | null;
  lastNext: string | null;
  retractStreak: number;
  staleFlagged: boolean;
  pHist: { t: Minute; p: number }[];
  lastRule: RuleId | null;
}

export const initMemory = (): Memory => ({
  state: 'QUIET',
  lastSentAt: null,
  lastSentP: null,
  lastNext: null,
  retractStreak: 0,
  staleFlagged: false,
  pHist: [],
  lastRule: null,
});

export interface DecideCtx {
  now: Minute;
  leadTimeMin: number;
  /** A report arrived this minute (holds are only logged then, to keep the log readable). */
  reportArrived: boolean;
  next: Backup | null;
  decideBy: Minute;
  station: string;
  leg1Train: string;
  leg2Dep: Minute;
}

export interface Draft {
  type: 'ALERT' | 'RETRACT' | 'HOLD' | 'STALE';
  rule?: RuleId;
  message: string;
}

/** Is risk rising compared with ~3 minutes ago? */
export function isRising(hist: { t: Minute; p: number }[], now: Minute, p: number): boolean {
  for (let i = hist.length - 1; i >= 0; i--) if (hist[i].t <= now - 3) return p - hist[i].p > 0.05;
  return false;
}

/**
 * The alert rules. Called once per sim minute.
 * - Alert when risk crosses the alert line (which slides down as the decision point nears),
 *   or when risk is rising and the decision point is here.
 * - Do not message again unless risk rose a lot or the best backup changed, and not within the cooldown.
 * - Retract ("connection looks safe again") once risk stays below the retract threshold.
 */
export function decide(mem: Memory, a: Assessment, ctx: DecideCtx): { mem: Memory; out: Draft[] } {
  const m: Memory = { ...mem };
  const out: Draft[] = [];
  const p = a.pMiss;
  const timeToDecision = a.expectedArr - ctx.now - ctx.leadTimeMin;
  const line = alertLine(timeToDecision);
  const since = m.lastSentAt == null ? Infinity : ctx.now - m.lastSentAt;
  const next = ctx.next;
  const nextKey = next?.trainNo ?? null;
  const plan = next ? `Take the ${fmt(next.dep)} to ${next.to}.` : 'No later train in the timetable today.';
  const by = `Decide by ${fmt(ctx.decideBy)}.`;

  const send = (type: 'ALERT' | 'RETRACT', rule: RuleId, message: string) => {
    out.push({ type, rule, message });
    m.lastSentAt = ctx.now;
    m.lastSentP = p;
    m.lastNext = nextKey;
    m.retractStreak = 0;
    m.lastRule = rule;
  };
  const hold = (rule: RuleId, message: string) => {
    m.lastRule = rule;
    if (ctx.reportArrived) out.push({ type: 'HOLD', rule, message });
  };
  const missed = () =>
    `You'll likely miss the ${fmt(ctx.leg2Dep)} (${pct(p)}% risk). ` +
    (next ? `Take the ${fmt(next.dep)} to ${next.to} instead. Decide by ${fmt(next.decideBy)}.` : 'No later train in the timetable today.');

  // Silence is not good news: say so once per quiet spell.
  if (ctx.reportArrived) m.staleFlagged = false;
  else if (a.delay1 != null && !a.arrived && a.age1 >= TH.staleMin && !m.staleFlagged) {
    out.push({ type: 'STALE', message: `No update for ${Math.round(a.age1)} min. Uncertainty widened to ±${Math.round(a.sigma1)} min.` });
    m.staleFlagged = true;
  }

  switch (m.state) {
    case 'QUIET':
    case 'RETRACTED': {
      const urgent = p >= TH.watch && timeToDecision <= TH.urgentWindowMin && isRising(m.pHist, ctx.now, p);
      if (p >= TH.missed) {
        send('ALERT', 'likely-missed', missed());
        m.state = 'MISSED';
      } else if (p >= line || urgent) {
        if (m.state === 'RETRACTED' && since < TH.cooldownMin && p < 0.75) {
          hold('cooldown', `Risk back to ${pct(p)}%, but the last message went out ${since} min ago. Holding.`);
        } else {
          send('ALERT', p >= line ? 'crossed-alert-line' : 'rising-near-decision', `Connection at ${ctx.station} at risk (${pct(p)}%). ${plan} ${by}`);
          m.state = 'ALERTED';
        }
      } else if (p >= TH.watch) {
        hold('below-alert-line', `Risk ${pct(p)}%: below the ${pct(line)}% alert line while there is time to wait. Staying quiet.`);
      }
      break;
    }
    case 'ALERTED':
    case 'MISSED': {
      if (p < TH.retract) {
        m.retractStreak++;
        if (m.retractStreak >= TH.retractStreak) {
          send(
            'RETRACT',
            'retract',
            `Connection looks safe again. Train ${ctx.leg1Train} is now ${Math.round(a.smoothed1)} min late; you should make the ${fmt(ctx.leg2Dep)}.`,
          );
          m.state = 'RETRACTED';
        } else {
          hold('waiting-to-retract', `Risk down to ${pct(p)}%. Waiting for it to hold before saying it's safe.`);
        }
        break;
      }
      m.retractStreak = 0;
      if (m.state === 'ALERTED' && p >= TH.missed) {
        if (since >= 3) {
          send('ALERT', 'likely-missed', missed());
          m.state = 'MISSED';
        }
        break;
      }
      if (m.state === 'MISSED' && p < 0.5) {
        send('ALERT', 'back-in-play', `The ${fmt(ctx.leg2Dep)} is possible again (${pct(p)}% risk). Stay ready to switch. ${by}`);
        m.state = 'ALERTED';
        break;
      }
      // Message again only if it got meaningfully worse or the backup changed. Improvements end in a retraction.
      const big = m.lastSentP != null && p - m.lastSentP >= TH.bigChange;
      const newNext = nextKey !== m.lastNext;
      if ((big || newNext) && since >= TH.cooldownMin) {
        send('ALERT', big ? 'risk-rose' : 'plan-b-changed', `Risk now ${pct(p)}%. ${plan} ${by}`);
      } else if (big || newNext) {
        hold('cooldown', `Meaningful change, but the last message went out ${since} min ago. Holding.`);
      } else if (m.lastSentP != null && p < m.lastSentP - 0.05) {
        hold('waiting-to-retract', `Risk easing to ${pct(p)}% (was ${pct(m.lastSentP)}%). Not low enough to call it safe.`);
      } else {
        hold('change-too-small', `Risk ${pct(p)}% (was ${pct(m.lastSentP ?? p)}% at the last message). Change too small to message again.`);
      }
      break;
    }
  }

  m.pHist = [...m.pHist.slice(-5), { t: ctx.now, p }];
  return { mem: m, out };
}
