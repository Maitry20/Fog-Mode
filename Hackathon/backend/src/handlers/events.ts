// The three event-driven Lambdas.
import type { EventBridgeEvent } from 'aws-lambda';
import type { AlertDecided, DelayReported } from '../core/ports';
import { service } from './deps';

/** EventBridge Scheduler, rate(1 minute): advance every running trip so alerts fire with no UI open. */
export async function tick() {
  const r = await service().tick();
  console.log(JSON.stringify({ msg: 'tick', ...r }));
  return r;
}

/** EventBridge rule on DelayReported: store the report on the trip at the current sim minute. */
export async function ingest(event: EventBridgeEvent<'DelayReported', DelayReported>) {
  await service().ingest(event.detail);
  console.log(JSON.stringify({ msg: 'delay ingested', ...event.detail }));
}

/** EventBridge rule on AlertDecided: de-dupe in DynamoDB, then publish through SNS. */
export async function notify(event: EventBridgeEvent<'AlertDecided', AlertDecided>) {
  const sent = await service().notify(event.detail);
  console.log(JSON.stringify({ msg: sent ? 'alert sent' : 'duplicate skipped', key: event.detail.key, type: event.detail.type }));
}
