import { describe, expect, it } from 'vitest';
import { MockApi, type KV } from './mock';
import { DEFAULT_TRIP } from '../sim/data';

function setup() {
  let t = 1_000_000;
  const mem = new Map<string, string>();
  const kv: KV = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
  const api = new MockApi(() => t, kv);
  return { api, kv, advance: (sec: number) => (t += sec * 1000) };
}

describe('MockApi (same contract as the live backend)', () => {
  it('creates, starts, and moves the sim clock at demo speed', async () => {
    const { api, advance } = setup();
    const { tripId } = await api.createTrip(DEFAULT_TRIP);
    await api.startSim(tripId, 'brief', 60);
    const a = await api.getState(tripId);
    advance(5); // 60x: 5 real seconds = 5 sim minutes
    const b = await api.getState(tripId);
    expect(b.clock - a.clock).toBe(5);
    expect(b.running).toBe(true);
    expect(b.run).toBe(1);
  });

  it('rejects a bad trip with a friendly message and the field', async () => {
    const { api } = setup();
    await expect(api.createTrip({ ...DEFAULT_TRIP, contact: 'not-an-email' })).rejects.toMatchObject({ status: 400, field: 'contact' });
    await expect(api.createTrip({ ...DEFAULT_TRIP, leg2: { ...DEFAULT_TRIP.leg2, schedDep: 380 } })).rejects.toMatchObject({ status: 400 });
  });

  it('quick +4 clicks add up instead of resending the same value', async () => {
    const { api } = setup();
    const { tripId } = await api.createTrip(DEFAULT_TRIP);
    await api.startSim(tripId, 'ontime', 10);
    await api.getState(tripId);
    const sent = [await api.reportDelay(tripId, 1, { delta: 4 }), await api.reportDelay(tripId, 1, { delta: 4 }), await api.reportDelay(tripId, 1, { delta: 4 })];
    expect(sent).toEqual([4, 8, 12]);
    expect((await api.getState(tripId)).delayMin).toBe(12);
  });

  it('pause stops the clock, silence marks the feed, restart starts a new run', async () => {
    const { api, advance } = setup();
    const { tripId } = await api.createTrip(DEFAULT_TRIP);
    await api.startSim(tripId, 'brief', 60);
    advance(2);
    await api.reportDelay(tripId, 1, { absolute: 9 });
    await api.control(tripId, 'silence');
    await api.control(tripId, 'pause');
    const p = await api.getState(tripId);
    advance(30);
    expect((await api.getState(tripId)).clock).toBe(p.clock);
    expect(p.feedSilent).toBe(true);
    expect(p.alerts[0].key).toBe('1:e1');
    await api.control(tripId, 'restart');
    const r = await api.getState(tripId);
    expect(r.run).toBe(2);
    expect(r.alerts).toHaveLength(0);
    expect(r.clock).toBe(r.startClock);
  });

  it('survives a reload (trips persist in storage)', async () => {
    const { api, kv } = setup();
    const { tripId } = await api.createTrip(DEFAULT_TRIP);
    await api.startSim(tripId, 'fog-gap', 10);
    const again = new MockApi(() => 1_000_000, kv);
    expect((await again.getState(tripId)).scenario).toBe('fog-gap');
  });

  it('404s for an unknown trip', async () => {
    const { api } = setup();
    await expect(api.getState('t_missing')).rejects.toMatchObject({ status: 404 });
  });

  it('computes the backtest (not hardcoded)', async () => {
    const { api } = setup();
    const b = await api.getBacktest();
    expect(b.journeys).toBe(1000);
    expect(b.rows.map((r) => r.rule)).toEqual(['Naive: delay > slack', 'Fog Mode']);
  });
});
