import { DynamoStore, EventBridgeBus, SnsNotifier } from '../adapters/aws';
import { RailRadar } from '../adapters/railradarTrains';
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
    trains: process.env.RAILRADAR_API_KEY?.trim() ? new RailRadar(process.env.RAILRADAR_API_KEY.trim()) : null,
    liveFeed: new RailRadarFeed(),
  });
  return svc;
}
