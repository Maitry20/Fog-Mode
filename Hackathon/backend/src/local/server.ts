// Runs the whole backend on your laptop with in-memory DynamoDB/EventBridge/SNS stand-ins.
// The frontend can use it in live mode:  VITE_API_MODE=live  VITE_API_BASE=http://localhost:8787
import { createServer } from 'node:http';
import { ConsoleNotifier, MemoryBus, MemoryStore } from '../adapters/memory';
import { RailRadar } from '../adapters/railradarTrains';
import { RailRadarFeed } from '../adapters/railradar';
import { TripService } from '../core/trips';
import { route } from '../core/router';

try {
  process.loadEnvFile('.env.local');
} catch {
  /* optional local secrets file */
}

const PORT = Number(process.env.PORT ?? 8787);

const store = new MemoryStore();
const bus = new MemoryBus();
const notifier = new ConsoleNotifier();
const liveFeed = new RailRadarFeed();
const key = process.env.RAILRADAR_API_KEY?.trim(); // from .env.local, which git ignores
const svc = new TripService({ store, bus, notifier, clock: { now: () => Date.now() }, liveFeed, trains: key ? new RailRadar(key) : null });
// "EventBridge rules"
bus.onDelay = (e) => svc.ingest(e);
bus.onAlert = (e) => svc.notify(e);
// "EventBridge Scheduler": every second instead of every minute, to keep up with demo speed.
setInterval(() => svc.tick().catch((e) => console.error('tick', e)), 1000);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks).toString('utf8') : null;
  const url = new URL(req.url ?? '/', 'http://local');
  const r = await route(svc, req.method ?? 'GET', url.pathname, body);
  if (!url.pathname.endsWith('/state')) console.log(`${req.method} ${url.pathname} → ${r.status}`);
  res.writeHead(r.status, { ...CORS, 'Content-Type': 'application/json' });
  res.end(r.body === undefined ? '' : JSON.stringify(r.body));
}).listen(PORT, () => console.log(`Fog Mode backend (local, in-memory) on http://localhost:${PORT}, live trains ${key ? 'on' : 'off (no RAILRADAR_API_KEY)'}`));
