// In-process stand-ins for DynamoDB, EventBridge and SNS. Used by the tests and `npm run local`.
import type { AlertDecided, Bus, DelayReported, Injection, Notifier, Store, TripRecord } from '../core/ports';

const clone = <T>(x: T): T => structuredClone(x);

export class MemoryStore implements Store {
  trips = new Map<string, TripRecord>();
  alerts = new Map<string, AlertDecided>();

  async getTrip(id: string) {
    const r = this.trips.get(id);
    return r ? clone(r) : null;
  }
  async putTrip(rec: TripRecord) {
    this.trips.set(rec.tripId, clone(rec));
  }
  async patchTrip(id: string, patch: Partial<TripRecord>) {
    const r = this.trips.get(id);
    if (r) Object.assign(r, clone(patch));
  }
  async addInjection(id: string, inj: Injection) {
    this.trips.get(id)?.injections.push(clone(inj));
  }
  async addEmitted(id: string, keys: string[]) {
    const r = this.trips.get(id);
    if (r) r.emitted = [...new Set([...r.emitted, ...keys])];
  }
  async listRunning() {
    return [...this.trips.values()].filter((r) => r.running).map(clone);
  }
  async claimAlert(a: AlertDecided) {
    const k = `${a.tripId}/${a.key}`;
    if (this.alerts.has(k)) return false;
    this.alerts.set(k, clone(a));
    return true;
  }
}

/** Delivers events to handlers in-process, like EventBridge rules would. */
export class MemoryBus implements Bus {
  onDelay: (e: DelayReported) => Promise<unknown> = async () => {};
  onAlert: (e: AlertDecided) => Promise<unknown> = async () => {};
  log: { type: string; detail: unknown }[] = [];

  async delayReported(e: DelayReported) {
    this.log.push({ type: 'DelayReported', detail: e });
    await this.onDelay(e);
  }
  async alertsDecided(es: AlertDecided[]) {
    for (const e of es) {
      this.log.push({ type: 'AlertDecided', detail: e });
      await this.onAlert(e);
    }
  }
}

export class ConsoleNotifier implements Notifier {
  sent: AlertDecided[] = [];
  subscribed = new Set<string>();
  constructor(private quiet = false) {}
  async send(a: AlertDecided) {
    this.sent.push(a);
    if (!this.quiet) console.log(`  SNS -> ${a.contact || '(no contact)'} [${a.type}] ${a.message}`);
  }
  async ensureSubscribed(contact: string) {
    this.subscribed.add(contact);
  }
}
