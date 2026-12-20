import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConsoleNotifier, MemoryBus, MemoryStore } from '../src/adapters/memory';
import { formatAlertEmail } from '../src/adapters/aws';
import { TripService } from '../src/core/trips';
import { route } from '../src/core/router';
import { DEFAULT_TRIP } from '../../frontend/src/sim/data';
import { runToEnd, watchStart } from '../../frontend/src/sim/engine';
import { scriptFor } from '../../frontend/src/sim/scenarios';
import type { Scenario, TripState } from '../../frontend/src/types';
import type { LiveFeed } from '../src/core/ports';

function setup(liveFeed?: LiveFeed) {
  let t = 1_700_000_000_000;
  const clock = { now: () => t };
  const store = new MemoryStore();
  const bus = new MemoryBus();
  const notifier = new ConsoleNotifier(true);
  const svc = new TripService({ store, bus, notifier, clock, liveFeed });
  bus.onDelay = (e) => svc.ingest(e);
  bus.onAlert = (e) => svc.notify(e);
  const call = async (method: string, path: string, body?: unknown) =>
    route(svc, method, path, body === undefined ? null : JSON.stringify(body));
  const advanceSec = (s: number) => {
    t += s * 1000;
  };
  return { svc, store, bus, notifier, call, advanceSec };
}

async function newTrip(call: ReturnType<typeof setup>['call'], extra: Record<string, unknown> = {}) {
  const r = await call('POST', '/trips', { ...DEFAULT_TRIP, contact: 'rider@example.com', ...extra });
  assert.equal(r.status, 201);
  return (r.body as { tripId: string }).tripId;
}

/** Poll like the frontend does, one real second (= one sim minute at 60x) at a time, until the trip ends. */
async function runToFinish(h: ReturnType<typeof setup>, id: string, onTick?: (s: TripState) => Promise<void>) {
  for (let i = 0; i < 400; i++) {
    h.advanceSec(1);
    const s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
    if (onTick) await onTick(s);
    if (s.finished) return s;
  }
  throw new Error('trip never finished');
}

test('stations and backtest', async () => {
  const { call } = setup();
  assert.equal((await call('OPTIONS', '/trips')).status, 204);
  const st = await call('GET', '/stations');
  assert.equal(st.status, 200);
  assert.ok((st.body as unknown[]).length >= 5);
  const bt = await call('GET', '/backtest');
  assert.equal(bt.status, 200);
  assert.equal((bt.body as { rows: unknown[] }).rows.length, 2);
});

test('rejects bad input', async () => {
  const { call } = setup();
  assert.equal((await call('POST', '/trips', { leg1: {} })).status, 400);
  const badStation = await call('POST', '/trips', { ...DEFAULT_TRIP, stationId: 'NOPE' });
  assert.equal(badStation.status, 400);
  assert.equal((badStation.body as { field?: string }).field, 'stationId');
  assert.equal((await call('GET', '/trips/t_missing/state')).status, 404);

  const id = await newTrip(call);
  assert.equal((await call('POST', `/sim/${id}/start`, { scenario: 'nope', speed: 60 })).status, 400);
  assert.equal((await call('POST', `/sim/${id}/start`, { scenario: 'brief', speed: 7 })).status, 400);
  assert.equal((await call('POST', `/sim/${id}/report`, { leg: 3, delayMin: 4 })).status, 400);
  assert.equal((await call('POST', `/sim/${id}/control`, { action: 'jump' })).status, 400);
  assert.equal((await route(setup().svc, 'POST', '/trips', '{bad json')).status, 400);
});

test('new trip is paused at the start and subscribes the email contact', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  assert.ok(h.notifier.subscribed.has('rider@example.com'));
  h.advanceSec(30);
  const s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.running, false);
  assert.equal(s.scenario, null);
  assert.equal(s.clock, watchStart(DEFAULT_TRIP, null));
});

test('brief scenario: same decisions as the frontend engine, each alert sent exactly once', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  assert.equal((await h.call('POST', `/sim/${id}/start`, { scenario: 'brief', speed: 60 })).status, 204);
  // Hammer it like a UI plus the scheduler running at the same time.
  const final = await runToFinish(h, id, async () => {
    await h.svc.tick();
    await h.call('GET', `/trips/${id}/state`);
  });

  const ref = runToEnd(final.trip, scriptFor('brief', final.trip));
  assert.deepEqual(final.alerts, ref.alerts);
  assert.deepEqual(
    h.notifier.sent.map((a) => [a.key, a.type, a.message]),
    ref.alerts.map((a) => [a.key, a.type, a.message]),
  );
  assert.ok(h.notifier.sent.length > 0);
  assert.ok(h.notifier.sent.every((a) => a.contact === 'rider@example.com'));
  assert.equal(final.running, false);
  assert.equal(h.store.trips.get(id)!.running, false);
});

test('fog gap: alerts during the silence, then plan B', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  await h.call('POST', `/sim/${id}/start`, { scenario: 'fog-gap', speed: 60 });
  const final = await runToFinish(h, id);
  const ref = runToEnd(final.trip, scriptFor('fog-gap', final.trip));
  assert.deepEqual(final.alerts, ref.alerts);
  assert.ok(h.notifier.sent.length >= 1);
  assert.ok(h.notifier.sent.some((a) => /07:15/.test(a.message)));
  assert.equal(final.outcome?.made, false);
});

test('flip-flop and ontime match engine and avoid alert spam', async () => {
  for (const scenario of ['flip-flop', 'ontime'] as Scenario[]) {
    const h = setup();
    const id = await newTrip(h.call);
    await h.call('POST', `/sim/${id}/start`, { scenario, speed: 60 });
    const final = await runToFinish(h, id);
    const ref = runToEnd(final.trip, scriptFor(scenario, final.trip));
    assert.deepEqual(final.alerts, ref.alerts, scenario);
    assert.equal(h.notifier.sent.length, ref.alerts.length, scenario);
  }
});

test('manual report goes through the bus and lands at the current sim minute', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  await h.call('POST', `/sim/${id}/start`, { scenario: 'ontime', speed: 60 });
  h.advanceSec(10);
  assert.equal((await h.call('POST', `/sim/${id}/report`, { leg: 1, delayMin: 20 })).status, 202);
  assert.equal(h.bus.log.filter((l) => l.type === 'DelayReported').length, 1);
  const s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.delayMin, 20);
  assert.ok(s.log.some((entry) => entry.at === s.startClock + 10 && entry.type === 'REPORT' && /manual/.test(entry.message)));
  assert.ok(h.notifier.sent.some((a) => a.type === 'ALERT'));
});

test('pause freezes the clock, resume continues, silence marks feed, restart re-arms alerts', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  await h.call('POST', `/sim/${id}/start`, { scenario: 'brief', speed: 60 });
  h.advanceSec(5);
  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'pause' })).status, 204);
  h.advanceSec(100);
  let s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.clock, s.startClock + 5);
  assert.equal(s.running, false);

  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'resume', speed: 10 })).status, 204);
  h.advanceSec(12); // 10x: 12 real seconds = 2 sim minutes
  s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.clock, s.startClock + 7);
  assert.equal(s.speed, 10);

  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'silence' })).status, 204);
  s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.feedSilent, true);

  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'resume', speed: 60 })).status, 204);
  await runToFinish(h, id);
  const firstRunSent = h.notifier.sent.length;
  assert.ok(firstRunSent >= 1);

  assert.equal((await h.call('POST', `/sim/${id}/control`, { action: 'restart' })).status, 204);
  s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.run, 2);
  await runToFinish(h, id);
  assert.ok(h.notifier.sent.length > firstRunSent, 'restart sends run 2 alerts');
  assert.ok(h.notifier.sent.some((a) => a.key.startsWith('2:')), 'run 2 alert keys start with 2:');
});

test('scheduler alone delivers alerts with no UI polling', async () => {
  const h = setup();
  const id = await newTrip(h.call);
  await h.call('POST', `/sim/${id}/start`, { scenario: 'brief', speed: 60 });
  for (let i = 0; i < 120; i++) {
    h.advanceSec(1);
    await h.svc.tick();
  }
  const ref = runToEnd(DEFAULT_TRIP, scriptFor('brief', DEFAULT_TRIP));
  assert.deepEqual(
    h.notifier.sent.map((a) => [a.key, a.type, a.message]),
    ref.alerts.map((a) => [a.key, a.type, a.message]),
  );
  assert.equal(h.store.trips.get(id)!.running, false);
  assert.equal((await h.svc.tick()).advanced, 0);
});

test('live feed syncs real train delay through EventBridge into trip state', async () => {
  const fakeFeed: LiveFeed = {
    enabled: true,
    provider: 'railradar',
    async getTrainLive(trainNo) {
      if (trainNo !== '12903') return null;
      return {
        trainNo: '12903',
        trainName: 'Golden Temple Mail',
        isLive: true,
        status: 'running',
        lastUpdatedAt: '2026-12-20T18:40:00+05:30',
        delayMin: 14,
        currentLocation: { stationCode: 'SWM', stationName: 'Sawai Madhopur', status: 'departed', speedKmh: 78, delayMinutes: 14 },
        route: [{ stationCode: 'KOTA', stationName: 'Kota Jn', delayArrival: 22 }],
      };
    },
    async getStationLive() {
      return null;
    },
  };
  const h = setup(fakeFeed);
  const status = await h.call('GET', '/live/status');
  assert.equal(status.status, 200);
  assert.deepEqual(status.body, { enabled: true, provider: 'railradar' });

  const id = await newTrip(h.call);
  await h.call('POST', `/sim/${id}/start`, { scenario: 'ontime', speed: 60 });
  const sync = await h.call('POST', `/trips/${id}/sync-live`);
  assert.equal(sync.status, 200);
  assert.equal((sync.body as { synced: boolean; leg1DelayMin: number }).synced, true);
  assert.equal((sync.body as { leg1DelayMin: number }).leg1DelayMin, 22);
  assert.equal(h.bus.log.filter((l) => l.type === 'DelayReported').length, 1);

  const s = (await h.call('GET', `/trips/${id}/state`)).body as TripState;
  assert.equal(s.delayMin, 22);
  assert.ok(h.notifier.sent.some((a) => a.type === 'ALERT'));

  const firstAlert = h.notifier.sent.find((a) => a.type === 'ALERT')!;
  const formatted = formatAlertEmail(firstAlert);
  assert.ok(formatted.subject.length <= 96 && /Kota Jn/.test(formatted.subject));
  assert.match(formatted.body, /JOURNEY SUMMARY/);
  assert.match(formatted.body, /12903/);
  assert.match(formatted.body, /RECOMMENDED BACKUP/);
});
