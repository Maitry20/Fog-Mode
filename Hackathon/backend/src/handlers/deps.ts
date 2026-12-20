import { DynamoStore, EventBridgeBus, SnsNotifier } from '../adapters/aws';
import { RailRadarFeed } from '../adapters/railradar';
import { TripService } from '../core/trips';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};

let svc: TripService | undefined;

/** One TripService per Lambda container, wired to the real AWS services and optional RailRadar live feed. */
export function service(): TripService {
  svc ??= new TripService({
    store: new DynamoStore(env('TABLE_NAME')),
    bus: new EventBridgeBus(env('BUS_NAME')),
    notifier: new SnsNotifier(env('TOPIC_ARN')),
    clock: { now: () => Date.now() },
    liveFeed: new RailRadarFeed(),
  });
  return svc;
}
