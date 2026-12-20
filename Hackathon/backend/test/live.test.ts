import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConsoleNotifier, MemoryBus, MemoryStore } from '../src/adapters/memory';
import { RailRadar } from '../src/adapters/railradarTrains';
import { TripService } from '../src/core/trips';
import { route } from '../src/core/router';
import type { TripState } from '../../frontend/src/types';

// A pretend RailRadar around New Delhi on 20 Dec 2026. No real requests are made.
const ist = (hm: string, day = 20) => `2026-12-${day}T${hm}:00+05:30`;
interface World {
  now: number;
  delay1: number | null;
  arrived: boolean;
  down: boolean;
  arr: string;
  dep: string;
  depDay: number;
  calls: string[];
}

function setup(over: Partial<World> = {}, withKey = true) {
  const w: World = { now: Date.parse(ist('08:30')), delay1: 5, arrived: false, down: false, arr: '09:00', dep: '09:30', depDay: 20, calls: [], ...over };
  const stop = (code: string, name: string, a: string | null, d: string | null, extra = {}) => ({ stationCode: code, stationName: name, isHalt: true, scheduledArrival: a, scheduledDeparture: d, status: 'upcoming', ...extra });
  const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
  const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code } }), { status });
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const u = new URL(url);
    w.calls.push(u.pathname + u.search);
    assert.equal((init.headers as Record<string, string>)['X-Api-Key'], 'test-key');
    assert.ok(!url.includes('test-key'), 'the key is never in a URL');
    if (w.down) return fail(500, 'INTERNAL');
    const live = { startDate: '2026-12-20', lastUpdatedAt: new Date(w.now).toISOString(), status: 'running', isLive: w.delay1 != null, trackingMode: w.delay1 == null ? 'none' : 'real-time' };
    if (u.pathname === '/v1/trains/11111/live') {
      const d = w.delay1 == null ? {} : { delayArrival: w.delay1, actualArrival: ist(w.arr), provenance: w.arrived ? 'observed' : 'predicted' };
      return ok({ ...live, trainNumber: '11111', trainName: 'First Express', route: [stop('LKO', 'Lucknow', null, ist('02:00')), stop('NDLS', 'New Delhi', ist(w.arr), null, { ...d, status: w.arrived ? 'at-station' : 'upcoming' })] });
    }
    if (u.pathname === '/v1/trains/22222/live')
      return ok({ ...live, startDate: `2026-12-${w.depDay}`, trainNumber: '22222', trainName: 'Second Express', route: [stop('NDLS', 'New Delhi', null, ist(w.dep, w.depDay), { delayDeparture: 0, provenance: 'predicted' }), stop('UMB', 'Ambala', ist('12:00', w.depDay), ist('12:05', w.depDay)), stop('ASR', 'Amritsar', ist('15:00', w.depDay), null)] });
    if (u.pathname.startsWith('/v1/trains/between/NDLS/'))
      return ok({ trains: [{ train: { number: '33333', name: 'Third Express' }, from: { departure: '10:15', day: 1 }, to: { arrival: '13:00', day: 1 } }, { train: { number: '22222', name: 'Second Express' }, from: { departure: w.dep, day: 1 }, to: { arrival: '12:00', day: 1 } }] });
    return fail(404, 'TRAIN_NOT_FOUND');
  }) as unknown as typeof fetch;

  const store = new MemoryStore();
  const bus = new MemoryBus();
  const notifier = new ConsoleNotifier(true);
  const svc = new TripService({ store, bus, notifier, clock: { now: () => w.now }, trains: withKey ? new RailRadar('test-key', fetchImpl, () => w.now) : null });
  bus.onDelay = (e) => svc.ingest(e);
  bus.onAlert = (e) => svc.notify(e);
  const call = (method: string, path: string, body?: unknown) => route(svc, method, path, body === undefined ? null : JSON.stringify(body));
  const state = async (id: string) => (await call('GET', `/trips/${id}/state`)).body as TripState;
  const pass = async (min: number) => {
    for (let i = 0; i < min; i++) {
      w.now += 60000;
      await svc.tick();
    }
  };
  return { w, svc, bus, notifier, call, state, pass };
}

const hm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const trip = (arr = '09:00', dep = hm('09:30'), to = 'Ambala') => ({
  leg1: { trainNo: '11111', from: 'Lucknow', to: 'New Delhi', schedDep: 120, schedArr: hm(arr) },
  leg2: { trainNo: '22222', from: 'New Delhi', to, schedDep: dep, schedArr: 720 },
  stationId: 'NDLS',
  traveller: { needsExtraTime: false },
  fogMode: false,
  leadTimeMin: 10,
  contact: 'rider@example.com',
});
async function start(h: ReturnType<typeof setup>, body: unknown = trip()) {
  const { tripId } = (await h.call('POST', '/trips', body)).body as { tripId: string };
  return { id: tripId, res: await h.call('POST', `/live/${tripId}/start`) };
}

test('without a key the app still runs, and says live trains are off', async () => {
  const h = setup({}, false);
  assert.deepEqual((await h.call('GET', '/live')).body, { available: false });
  assert.equal((await h.call('GET', '/trains/11111/at/NDLS')).status, 503);
  assert.equal((await start(h)).res.status, 503);
});

test('looks up a train at any station', async () => {
  const h = setup();
  const t = (await h.call('GET', '/trains/22222/at/NDLS')).body as { name: string; after: { name: string }[]; delayMin: number };
  assert.equal(t.name, 'Second Express');
  assert.deepEqual(t.after.map((s) => s.name), ['Ambala', 'Amritsar']);
  assert.equal((await h.call('GET', '/trains/22222/at/BPL')).status, 400);
  assert.equal((await h.call('GET', '/trains/99999/at/NDLS')).status, 404);
  assert.equal((await h.call('GET', '/trains/..%2Fx/at/NDLS')).status, 400);
  assert.equal((await h.call('GET', '/trains/22222/at/NOPE')).status, 404);
});

test('follows the real clock and delay, and only suggests real backups', async () => {
  const h = setup();
  const { id, res } = await start(h);
  assert.equal(res.status, 204);
  const s = await h.state(id);
  assert.equal(s.clock, hm('08:30'));
  assert.equal(s.speed, 1);
  assert.equal(s.delayMin, 5);
  assert.equal(s.live?.source, 'RailRadar');
  assert.deepEqual(s.backups.map((b) => [b.trainNo, b.dep, b.reliability]), [['33333', hm('10:15'), null]]);
  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'pause' })).status, 400);
  assert.equal((await h.call('POST', `/sim/${id}/report`, { leg: 1, delayMin: 3 })).status, 400);
});

test('a growing delay alerts the traveller with a real train', async () => {
  const h = setup();
  const { id } = await start(h);
  h.w.delay1 = 35;
  await h.pass(12);
  const s = await h.state(id);
  assert.equal(s.level, 'red');
  assert.match(h.notifier.sent[0].message, /10:15/);
  assert.equal(new Set(h.notifier.sent.map((a) => a.key)).size, h.notifier.sent.length);
});

test('never assumes the train arrived: waits for the feed to say so', async () => {
  const h = setup({ delay1: null });
  const { id } = await start(h);
  await h.pass(45); // 09:15, a quarter of an hour after it was due
  let s = await h.state(id);
  assert.equal(s.arrived, false);
  assert.match(s.live!.note!, /No live position for 11111/);
  h.w.delay1 = 12;
  h.w.arrived = true;
  await h.pass(6);
  s = await h.state(id);
  assert.equal(s.arrived, true);
  assert.equal(s.expectedArr, hm('09:12'));
  await h.pass(40);
  s = await h.state(id);
  assert.equal(s.finished, true);
  assert.equal(s.running, false);
});

test('an outage is a quiet feed, not good news', async () => {
  const h = setup();
  const { id } = await start(h);
  const before = (await h.state(id)).sigmaMin;
  h.w.down = true;
  await h.pass(16);
  const s = await h.state(id);
  assert.equal(s.stale, true);
  assert.ok(s.sigmaMin > before);
  assert.match(s.live!.note!, /didn't answer/);
});

test('spends few requests', async () => {
  const h = setup();
  await start(h);
  const n = h.w.calls.length;
  assert.equal(n, 3);
  await h.pass(30);
  assert.ok(h.w.calls.length - n <= 12, `${h.w.calls.length - n} requests in 30 min`);
});

test('a connection after midnight', async () => {
  const h = setup({ now: Date.parse(ist('23:10')), arr: '23:40', dep: '00:20', depDay: 21 });
  const { id, res } = await start(h, trip('23:40', hm('00:20') + 1440));
  assert.equal(res.status, 204, JSON.stringify(res.body));
  const s = await h.state(id);
  assert.equal(s.trip.leg2.schedDep - s.trip.leg1.schedArr, 40);
  assert.equal(s.level, 'green');
  assert.equal(s.backups[0].dep, hm('10:15') + 1440);
});

test('a train that takes days: uses the run that arrives today, not the one that left today', async () => {
  const calls: string[] = [];
  const now = Date.parse(ist('08:30'));
  const feed = new RailRadar(
    'k',
    (async (url: string) => {
      const start = new URL(url).searchParams.get('date') === '2026-12-19' ? 19 : 20;
      calls.push(url);
      return new Response(JSON.stringify({ success: true, data: { trainNumber: '11111', trainName: 'Long Mail', startDate: `2026-12-${start}`, status: 'running', isLive: true, trackingMode: 'real-time', route: [
        { stationCode: 'SBC', stationName: 'Bengaluru', isHalt: true, scheduledDeparture: ist('06:00', start), status: 'departed' },
        { stationCode: 'NDLS', stationName: 'New Delhi', isHalt: true, scheduledArrival: ist('09:00', start + 1), delayArrival: start === 19 ? 24 : 0, status: 'upcoming' },
      ] } }));
    }) as unknown as typeof fetch,
    () => now,
  );
  const svc = new TripService({ store: new MemoryStore(), bus: new MemoryBus(), notifier: new ConsoleNotifier(true), clock: { now: () => now }, trains: feed });
  assert.equal((await svc.trainAt('11111', 'NDLS')).delayMin, 24);
  assert.equal(calls.length, 2);
});

test('refuses a connection that has already left', async () => {
  const h = setup({ now: Date.parse(ist('11:00')) });
  const { res } = await start(h);
  assert.equal(res.status, 409);
  assert.match((res.body as { error: string }).error, /already left/);
});
