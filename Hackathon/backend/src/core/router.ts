import { HttpError, type TripService } from './trips';

export interface HttpResponse {
  status: number;
  body?: unknown;
}

/** Maps the API contract's routes onto the trip service. Shared by the Lambda handler and the local server. */
export async function route(svc: TripService, method: string, path: string, rawBody: string | null): Promise<HttpResponse> {
  if (method.toUpperCase() === 'OPTIONS') return { status: 204 };
  const p = path.replace(/\/+$/, '') || '/';
  let body: Record<string, unknown> = {};
  if (rawBody) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { status: 400, body: { error: 'Body is not valid JSON' } };
    }
  }

  let m: RegExpMatchArray | null;
  try {
    if (method === 'GET' && p === '/stations') return { status: 200, body: svc.listStations() };
    if (method === 'GET' && p === '/backtest') return { status: 200, body: svc.backtest() };
    if (method === 'GET' && p === '/health') return { status: 200, body: { ok: true } };
    if (method === 'GET' && p === '/live') return { status: 200, body: { available: svc.hasTrains } };
    if (method === 'GET' && (m = p.match(/^\/stations\/([^/]+)\/board$/))) {
      return { status: 200, body: await svc.board(decodeURIComponent(m[1])) };
    }
    if (method === 'GET' && (m = p.match(/^\/trains\/([^/]+)\/at\/([^/]+)$/))) {
      return { status: 200, body: await svc.trainAt(decodeURIComponent(m[1]), decodeURIComponent(m[2])) };
    }
    if (method === 'POST' && (m = p.match(/^\/live\/([^/]+)\/start$/))) {
      await svc.startLive(decodeURIComponent(m[1]));
      return { status: 204 };
    }
    if (method === 'GET' && p === '/live/status') return { status: 200, body: svc.liveStatus() };
    if (method === 'GET' && (m = p.match(/^\/live\/trains\/([^/]+)$/))) {
      return { status: 200, body: await svc.getLiveTrain(decodeURIComponent(m[1])) };
    }
    if (method === 'GET' && (m = p.match(/^\/live\/stations\/([^/]+)$/))) {
      return { status: 200, body: await svc.getLiveStation(decodeURIComponent(m[1])) };
    }
    if (method === 'POST' && p === '/trips') return { status: 201, body: await svc.createTrip(body) };
    if (method === 'GET' && (m = p.match(/^\/trips\/([^/]+)\/state$/))) {
      return { status: 200, body: await svc.getState(decodeURIComponent(m[1])) };
    }
    if (method === 'POST' && (m = p.match(/^\/trips\/([^/]+)\/sync-live$/))) {
      return { status: 200, body: await svc.syncLive(decodeURIComponent(m[1])) };
    }
    if (method === 'POST' && (m = p.match(/^\/sim\/([^/]+)\/start$/))) {
      await svc.startSim(decodeURIComponent(m[1]), body);
      return { status: 204 };
    }
    if (method === 'POST' && (m = p.match(/^\/sim\/([^/]+)\/control$/))) {
      await svc.control(decodeURIComponent(m[1]), body);
      return { status: 204 };
    }
    if (method === 'POST' && (m = p.match(/^\/sim\/([^/]+)\/report$/))) {
      await svc.report(decodeURIComponent(m[1]), body);
      return { status: 202 };
    }
    return { status: 404, body: { error: `No route for ${method} ${p}` } };
  } catch (e) {
    if (e instanceof HttpError) {
      return { status: e.status, body: { error: e.message, ...(e.field ? { field: e.field } : {}) } };
    }
    console.error(e);
    return { status: 500, body: { error: 'Internal error' } };
  }
}
