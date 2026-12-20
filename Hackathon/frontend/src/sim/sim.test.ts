import { describe, expect, it } from 'vitest';
import type { Injection, Scenario } from '../types';
import { replay } from './engine';
import { DEFAULT_TRIP, STATIONS } from './data';
import { assess, effectiveTransfer, TH } from './model';
import { runBacktest } from './backtest';
import { rankBackups } from './backups';

const T = DEFAULT_TRIP;
const END = 2000;

describe('engine', () => {
  it('is deterministic: same inputs, same state', () => {
    const inj: Injection[] = [{ kind: 'report', at: 365, leg: 1, delayMin: 9 }, { kind: 'silence', at: 368 }];
    for (const sc of ['brief', 'fog-gap', 'flip-flop', 'ontime'] as Scenario[]) {
      expect(JSON.stringify(replay(T, sc, inj, 380))).toBe(JSON.stringify(replay(T, sc, inj, 380)));
    }
  });

  it('replays fast (about 1 ms)', () => {
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) replay(T, 'flip-flop', [], END);
    expect((performance.now() - t0) / 50).toBeLessThan(10);
  });

  it('only uses what was known at `now`', () => {
    const early = replay(T, 'brief', [], 380);
    const full = replay(T, 'brief', [], END);
    expect(full.alerts.slice(0, early.alerts.length)).toEqual(early.alerts);
    expect(early.log.every((l) => l.at <= 380)).toBe(true);
  });

  it('gives alerts stable, unique keys', () => {
    const s = replay(T, 'fog-gap', [], END, { run: 3 });
    const keys = s.alerts.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys[0]).toBe('3:e1');
  });
});

describe('scenarios', () => {
  it('brief: the delay builds and an alert fires before the decision point', () => {
    const s = replay(T, 'brief', [], END);
    const first = s.alerts[0];
    expect(first.type).toBe('ALERT');
    // Before the decision point (expected arrival minus lead time) at that moment.
    expect(first.at).toBeLessThan(replay(T, 'brief', [], first.at).decideBy);
    expect(first.message).toMatch(/Take the 07:15/);
  });

  it('fog-gap: warns during the gap, then calls the miss', () => {
    const s = replay(T, 'fog-gap', [], END);
    expect(s.alerts.map((a) => a.rule)).toEqual(['crossed-alert-line', 'likely-missed']);
    expect(s.log.some((l) => l.type === 'STALE')).toBe(true);
  });

  it('flip-flop: no alert spam on a noisy feed', () => {
    const s = replay(T, 'flip-flop', [], END);
    expect(s.alerts).toHaveLength(0);
    expect(s.log.filter((l) => l.type === 'HOLD').length).toBeGreaterThan(0);
  });

  it('ontime: stays green and silent', () => {
    const s = replay(T, 'ontime', [], END);
    expect(s.alerts).toHaveLength(0);
    expect(s.riskHistory.every((h) => h.p < TH.watch)).toBe(true);
    expect(s.outcome?.made).toBe(true);
  });
});

describe('model', () => {
  it('staleness widens uncertainty: silence makes it more cautious, never more relaxed', () => {
    const base = {
      watchStart: 340,
      schedArr1: 390,
      schedDep2: 405,
      reports1: [{ at: 360, leg: 1 as const, delayMin: 9, source: 'feed' as const }],
      reports2: [],
      transfer: STATIONS[0].platformChange,
      fog: false,
    };
    // Same minutes to go, different ages of the last report.
    const fresh = assess({ ...base, now: 361 });
    const stale = assess({ ...base, now: 361, reports1: [{ ...base.reports1[0], at: 340 }] });
    expect(stale.sigma1).toBeGreaterThan(fresh.sigma1);
    // With slack negative, more uncertainty can only pull risk toward 50%, never toward "safe".
    expect(stale.pMiss).toBeGreaterThan(0.5);
  });

  it('silence pressed in the same minute as a manual report still silences the feed', () => {
    const inj: Injection[] = [{ kind: 'report', at: 372, leg: 1, delayMin: 9 }, { kind: 'silence', at: 372 }];
    expect(replay(T, 'brief', inj, 373).feedSilent).toBe(true);
    inj.push({ kind: 'report', at: 375, leg: 1, delayMin: 0 });
    expect(replay(T, 'brief', inj, 376).feedSilent).toBe(false);
  });

  it('a silent feed keeps risk elevated in the replay', () => {
    const inj: Injection[] = [{ kind: 'report', at: 371, leg: 1, delayMin: 9 }, { kind: 'silence', at: 372 }];
    const a = replay(T, 'brief', inj, 373);
    const b = replay(T, 'brief', inj, 384);
    expect(b.feedSilent).toBe(true);
    expect(b.stale).toBe(true);
    expect(b.sigmaMin).toBeGreaterThan(a.sigmaMin);
    expect(b.level).toBe('red');
  });

  it('"I need extra time" widens the platform change and raises risk', () => {
    const pc = STATIONS[0].platformChange;
    const ext = effectiveTransfer(pc, true);
    expect(ext.min).toBeGreaterThanOrEqual(pc.min);
    expect(ext.typical).toBeGreaterThan(pc.typical);
    expect(ext.max - ext.min).toBeGreaterThan(pc.max - pc.min);
    const inj: Injection[] = [{ kind: 'report', at: 371, leg: 1, delayMin: 4 }];
    const plain = replay(T, 'brief', inj, 372);
    const slow = replay({ ...T, traveller: { needsExtraTime: true } }, 'brief', inj, 372);
    expect(slow.pMiss).toBeGreaterThan(plain.pMiss);
  });
});

describe('rules', () => {
  it('demo flow: 5 min late stays quiet, 9 alerts, silence stays cautious, recovery retracts', () => {
    const inj: Injection[] = [{ kind: 'report', at: 371, leg: 1, delayMin: 5 }];
    const five = replay(T, 'brief', inj, 372);
    expect(five.alerts).toHaveLength(0);
    expect(five.level).toBe('green');

    inj.push({ kind: 'report', at: 373, leg: 1, delayMin: 9 });
    const nine = replay(T, 'brief', inj, 373);
    expect(nine.alerts).toHaveLength(1);
    expect(nine.level).toBe('red');
    expect(nine.alertActive).toBe(true);
    expect(nine.decideBy).toBeGreaterThan(nine.clock);

    inj.push({ kind: 'silence', at: 374 });
    const quiet = replay(T, 'brief', inj, 385);
    expect(quiet.alerts).toHaveLength(1); // no spam while silent
    expect(quiet.level).toBe('red');

    expect(quiet.stale).toBe(true);

    inj.push({ kind: 'report', at: 386, leg: 1, delayMin: 0 });
    const ok = replay(T, 'brief', inj, 389);
    expect(ok.alerts.map((a) => a.type)).toEqual(['ALERT', 'RETRACT']);
    expect(ok.alerts[1].message).toMatch(/safe again/);
    expect(ok.alertActive).toBe(false);
    expect(ok.level).toBe('green');
  });

  it('does not re-alert for a small change', () => {
    const inj: Injection[] = [
      { kind: 'report', at: 371, leg: 1, delayMin: 9 },
      { kind: 'report', at: 374, leg: 1, delayMin: 10 },
      { kind: 'report', at: 377, leg: 1, delayMin: 9 },
    ];
    expect(replay(T, 'brief', inj, 379).alerts).toHaveLength(1);
  });

  it('manual reports take over from the scripted feed', () => {
    const s = replay(T, 'brief', [{ kind: 'report', at: 371, leg: 1, delayMin: 0 }], END);
    expect(s.log.filter((l) => l.type === 'REPORT' && l.at > 371 && !/arrived/.test(l.message))).toHaveLength(0);
    expect(s.outcome?.arrivedAt).toBe(T.leg1.schedArr);
  });
});

describe('backups', () => {
  it('decideBy is never later than that backup departs', () => {
    for (const sc of ['brief', 'fog-gap', 'flip-flop', 'ontime'] as Scenario[]) {
      for (const now of [345, 365, 385, 400]) {
        const s = replay(T, sc, [], now);
        expect(s.backups.length).toBeGreaterThan(0);
        for (const b of s.backups) expect(b.decideBy).toBeLessThanOrEqual(b.dep);
        expect(s.decideBy).toBeLessThanOrEqual(s.nextTrain!.decideBy);
      }
    }
  });

  it('ranks by arrival time, then reliability', () => {
    const s = replay(T, 'ontime', [], 360);
    const arr = s.backups.map((b) => b.arr);
    expect(arr).toEqual([...arr].sort((x, y) => x - y));
    // The 09:20 departs after the 08:35 but arrives first, so it ranks first.
    expect(s.backups.findIndex((b) => b.trainNo === '12961')).toBeLessThan(s.backups.findIndex((b) => b.trainNo === '19037'));
  });

  it('a custom destination with no sample trains gives no backups', () => {
    const a = assess({ now: 360, watchStart: 340, schedArr1: 390, schedDep2: 405, reports1: [], reports2: [], transfer: STATIONS[0].platformChange, fog: false });
    expect(rankBackups({ ...T.leg2, to: 'Nowhere' }, a)).toEqual([]);
  });
});

describe('backtest', () => {
  it('is reproducible with a fixed seed', () => {
    expect(runBacktest(200, 42)).toEqual(runBacktest(200, 42));
    expect(runBacktest(200, 42)).not.toEqual(runBacktest(200, 43));
  });

  it('computes both rules with sane values', () => {
    const b = runBacktest(300, 42);
    expect(b.rows).toHaveLength(2);
    for (const r of b.rows) {
      expect(r.falseAlarmRate).toBeGreaterThanOrEqual(0);
      expect(r.falseAlarmRate).toBeLessThanOrEqual(1);
      expect(r.missedConnectionRate).toBeLessThanOrEqual(1);
    }
    // The headline: far fewer mixed signals than the naive rule.
    expect(b.rows[1].mixedSignalsPerJourney).toBeLessThan(b.rows[0].mixedSignalsPerJourney / 2);
  });
});
