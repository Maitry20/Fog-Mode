import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { ListSubscriptionsByTopicCommand, PublishCommand, SNSClient, SubscribeCommand } from '@aws-sdk/client-sns';
import type { AlertDecided, Bus, DelayReported, Injection, Notifier, Store, TripRecord } from '../core/ports';
import { isEmail, isPhone } from '../core/trips';

/*
 * One DynamoDB table:
 *   pk = TRIP#<id>  sk = META                 trip record (clock anchors, scenario, injected reports, emitted alert keys)
 *   pk = TRIP#<id>  sk = ALERT#<run>:<event>  one row per alert actually sent (the de-dupe guard and the "last alert sent" log)
 *   gsi1pk = RUNNING on trips whose clock is running (sparse index the scheduler queries)
 *   expiresAt = TTL
 */
export class DynamoStore implements Store {
  private db: DynamoDBDocumentClient;
  constructor(private table: string) {
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private key = (tripId: string) => ({ pk: `TRIP#${tripId}`, sk: 'META' });

  private toRec(item: Record<string, unknown> | undefined): TripRecord | null {
    if (!item) return null;
    const { pk: _pk, sk: _sk, gsi1pk: _g, emitted, ...rest } = item;
    return { ...(rest as Omit<TripRecord, 'emitted'>), emitted: emitted instanceof Set ? [...emitted] : [] };
  }

  async getTrip(tripId: string) {
    const r = await this.db.send(new GetCommand({ TableName: this.table, Key: this.key(tripId), ConsistentRead: true }));
    return this.toRec(r.Item);
  }

  async putTrip(rec: TripRecord) {
    const { emitted, ...rest } = rec;
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: {
          ...this.key(rec.tripId),
          ...rest,
          ...(emitted.length ? { emitted: new Set(emitted) } : {}),
          ...(rec.running ? { gsi1pk: 'RUNNING' } : {}),
        },
      }),
    );
  }

  async patchTrip(tripId: string, patch: Parameters<Store['patchTrip']>[1]) {
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const sets: string[] = [];
    Object.entries(patch).forEach(([k, v], i) => {
      names[`#k${i}`] = k;
      values[`:v${i}`] = v;
      sets.push(`#k${i} = :v${i}`);
    });
    let expr = sets.length ? `SET ${sets.join(', ')}` : '';
    if (patch.running === true) {
      names['#g'] = 'gsi1pk';
      values[':g'] = 'RUNNING';
      expr += `${expr ? ', ' : 'SET '}#g = :g`;
    } else if (patch.running === false) {
      names['#g'] = 'gsi1pk';
      expr += ' REMOVE #g';
    }
    if (!expr) return;
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: this.key(tripId),
        UpdateExpression: expr,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: Object.keys(values).length ? values : undefined,
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  }

  async addInjection(tripId: string, inj: Injection) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: this.key(tripId),
        UpdateExpression: 'SET injections = list_append(if_not_exists(injections, :empty), :inj)',
        ExpressionAttributeValues: { ':inj': [inj], ':empty': [] },
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  }

  async addEmitted(tripId: string, keys: string[]) {
    if (!keys.length) return;
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: this.key(tripId),
        UpdateExpression: 'ADD emitted :k',
        ExpressionAttributeValues: { ':k': new Set(keys) },
        ConditionExpression: 'attribute_exists(pk)',
      }),
    );
  }

  async listRunning() {
    const out: TripRecord[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          IndexName: 'gsi1',
          KeyConditionExpression: 'gsi1pk = :r',
          ExpressionAttributeValues: { ':r': 'RUNNING' },
          ExclusiveStartKey: start,
        }),
      );
      for (const it of r.Items ?? []) {
        // The index projects keys only; read the full item.
        const rec = await this.getTrip(String(it.pk).slice('TRIP#'.length));
        if (rec?.running) out.push(rec);
      }
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }

  async claimAlert(a: AlertDecided) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: {
            pk: `TRIP#${a.tripId}`,
            sk: `ALERT#${a.key}`,
            type: a.type,
            message: a.message,
            simAt: a.at,
            pMiss: a.pMiss,
            rule: a.rule,
            contact: a.contact,
            sentAt: Date.now(),
            expiresAt: Math.floor(Date.now() / 1000) + 24 * 3600,
          },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
      return true;
    } catch (e) {
      if ((e as { name?: string }).name === 'ConditionalCheckFailedException') return false;
      throw e;
    }
  }
}

export class EventBridgeBus implements Bus {
  private eb = new EventBridgeClient({});
  constructor(private busName: string) {}

  async delayReported(e: DelayReported) {
    await this.put([{ Source: 'fogmode.feed', DetailType: 'DelayReported', Detail: JSON.stringify(e) }]);
  }

  async alertsDecided(es: AlertDecided[]) {
    await this.put(es.map((e) => ({ Source: 'fogmode.engine', DetailType: 'AlertDecided', Detail: JSON.stringify(e) })));
  }

  private async put(entries: { Source: string; DetailType: string; Detail: string }[]) {
    for (let i = 0; i < entries.length; i += 10) {
      const batch = entries.slice(i, i + 10).map((e) => ({ ...e, EventBusName: this.busName }));
      const r = await this.eb.send(new PutEventsCommand({ Entries: batch }));
      if (r.FailedEntryCount) throw new Error(`EventBridge rejected ${r.FailedEntryCount} event(s)`);
    }
  }
}

const SUBJECT: Record<string, string> = {
  ALERT: 'Connection alert',
  RETRACT: 'Connection safe again',
};

export class SnsNotifier implements Notifier {
  private sns = new SNSClient({});
  constructor(private topicArn: string) {}

  async send(a: AlertDecided) {
    const subject = `Fog Mode: ${SUBJECT[a.type] ?? a.type}`;
    // Topic: email subscribers, filtered to their own contact.
    await this.sns.send(
      new PublishCommand({
        TopicArn: this.topicArn,
        Subject: subject,
        Message: a.message,
        MessageAttributes: {
          contact: { DataType: 'String', StringValue: a.contact || 'none' },
          type: { DataType: 'String', StringValue: a.type },
          tripId: { DataType: 'String', StringValue: a.tripId },
        },
      }),
    );
    // Direct SMS for phone contacts (best effort due to SNS SMS sandbox / sender registration limits).
    if (a.contact && isPhone(a.contact)) {
      try {
        await this.sns.send(
          new PublishCommand({
            PhoneNumber: a.contact.replace(/[\s-]/g, ''),
            Message: `Fog Mode: ${a.message}`,
            MessageAttributes: { 'AWS.SNS.SMS.SMSType': { DataType: 'String', StringValue: 'Transactional' } },
          }),
        );
      } catch (err) {
        console.warn('Best-effort SMS delivery failed:', err);
      }
    }
  }

  async ensureSubscribed(contact: string) {
    if (!isEmail(contact)) return;
    let token: string | undefined;
    do {
      const r = await this.sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: this.topicArn, NextToken: token }));
      if (r.Subscriptions?.some((s) => s.Protocol === 'email' && s.Endpoint?.toLowerCase() === contact.toLowerCase())) return;
      token = r.NextToken;
    } while (token);
    await this.sns.send(
      new SubscribeCommand({
        TopicArn: this.topicArn,
        Protocol: 'email',
        Endpoint: contact,
        Attributes: { FilterPolicy: JSON.stringify({ contact: [contact] }) },
      }),
    );
  }
}
