import { describe, expect, it } from 'vitest';
import { LiveApi } from './live';
import { MockApi, type KV } from './mock';
import { ApiRequestError } from './client';
import { DEFAULT_TRIP } from '../sim/data';

/**
 * A fake backend that speaks the documented HTTP contract (API_CONTRACT.md), built on MockApi.
 * Proves LiveApi sends the right method, path and body, and handles the status codes.
 */
function fakeBackend() {
  const store = new Map<string, string>();
  const kv: KV = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) };
  const be = new MockApi(() => 0, kv);
  const calls: { method: string; path: string; body: unknown }[] = [];
  const json = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: u.pathname, body });
    const p = u.pathname.split('/').filter(Boolean);
    try {
      if (method === 'GET' && u.pathname === '/stations') return json(200, await be.getStations());
      if (method === 'GET' && u.pathname === '/backtest') return json(200, await be.getBacktest());
      if (method === 'POST' && u.pathname === '/trips') return json(201, await be.createTrip(body));
      if (method === 'GET' && p[0] === 'trips' && p[2] === 'state') return json(200, await be.getState(p[1]));
      if (method === 'POST' && p[0] === 'sim' && p[2] === 'start') return (await be.startSim(p[1], body.scenario, body.speed), json(204));
      if (method === 'POST' && p[0] === 'sim' && p[2] === 'control') return (await be.control(p[1], body.action, body.speed), json(204));
      if (method === 'POST' && p[0] === 'sim' && p[2] === 'report') return (await be.reportDelay(p[1], body.leg, { absolute: body.delayMin }), json(202));
      return json(404, { error: 'Not found' });
    } catch (e) {
      const err = e as ApiRequestError;
      return json(err.status || 500, { error: err.message, field: err.field });
    }
  };
  return { fetchImpl, calls };
}

describe('LiveApi speaks the backend contract', () => {
  it('uses the documented routes, bodies and status codes', async () => {
    const { fetchImpl, calls } = fakeBackend();
    const orig = globalThis.fetch;
    globalThis.fetch = fetchImpl as typeof fetch;
    try {
      const api = new LiveApi('http://api.test');
      expect((await api.getStations()).length).toBeGreaterThanOrEqual(5);
      const { tripId } = await api.createTrip(DEFAULT_TRIP);
      await api.startSim(tripId, 'brief', 10);
      const s = await api.getState(tripId);
      expect(s.tripId).toBe(tripId);
      expect(await api.reportDelay(tripId, 1, { delta: 4 })).toBe((s.delayMin ?? 0) + 4);
      await api.control(tripId, 'silence');
      await api.control(tripId, 'pause', 60);

      expect(calls.map((c) => `${c.method} ${c.path.replace(tripId, ':id')}`)).toEqual([
        'GET /stations',
        'POST /trips',
        'POST /sim/:id/start',
        'GET /trips/:id/state',
        'POST /sim/:id/report',
        'POST /sim/:id/control',
        'POST /sim/:id/control',
      ]);
      expect(calls[2].body).toEqual({ scenario: 'brief', speed: 10 });
      expect(calls[4].body).toEqual({ leg: 1, delayMin: (s.delayMin ?? 0) + 4 });
      expect(calls[5].body).toEqual({ action: 'silence' });
      expect(calls[6].body).toEqual({ action: 'pause', speed: 60 });
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('turns error bodies into friendly errors, and network failure into status 0', async () => {
    const { fetchImpl } = fakeBackend();
    const orig = globalThis.fetch;
    try {
      globalThis.fetch = fetchImpl as typeof fetch;
      const api = new LiveApi('http://api.test');
      await expect(api.createTrip({ ...DEFAULT_TRIP, contact: 'nope' })).rejects.toMatchObject({ status: 400, field: 'contact' });
      await expect(api.getState('t_missing')).rejects.toMatchObject({ status: 404 });
      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;
      await expect(api.getStations()).rejects.toMatchObject({ status: 0 });
    } finally {
      globalThis.fetch = orig;
    }
  });
});
