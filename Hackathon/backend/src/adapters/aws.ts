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

const fmtClock = (m: number) => {
  const mm = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
};

/** Format a clean, structured plain-text subject (< 100 chars for SNS) and body for email alerts. */
export function formatAlertEmail(a: AlertDecided): { subject: string; body: string } {
  const riskPct = Math.round(a.pMiss * 100);
  const station = a.stationName ?? a.leg1?.to ?? 'your interchange';
  const train1 = a.leg1 ? `Train ${a.leg1.trainNo}` : 'Train 1';

  let subject: string;
  if (a.type === 'RETRACT') {
    subject = `Fog Mode: Connection safe again at ${station} (${train1})`;
  } else if (a.rule === 'likely-missed') {
    subject = `Fog Mode URGENT: Likely miss at ${station} (${riskPct}% risk) — ${train1}`;
  } else {
    subject = `Fog Mode Alert: ${station} connection at risk (${riskPct}%) — ${train1}`;
  }
  subject = subject.replace(/[\r\n]+/g, ' ').slice(0, 96);

  const lines: string[] = [
    a.type === 'RETRACT'
      ? 'FOG MODE — CONNECTION SAFE AGAIN'
      : 'FOG MODE — INDIAN RAILWAYS CONNECTION ALERT',
    '='.repeat(48),
    '',
    a.message,
    '',
  ];

  if (a.leg1 || a.leg2) {
    lines.push('JOURNEY SUMMARY');
    if (a.leg1 && a.leg2) {
      lines.push(`- Route:      ${a.leg1.from} -> ${station} -> ${a.leg2.to}`);
    }
    if (a.leg1) {
      const delayTxt = typeof a.delayMin === 'number' && a.delayMin > 0 ? ` (+${Math.round(a.delayMin)} min late)` : '';
      const name1 = a.leg1.name ? ` (${a.leg1.name})` : '';
      lines.push(`- Train 1:    ${a.leg1.trainNo}${name1} · due ${fmtClock(a.leg1.schedArr)}${delayTxt}`);
    }
    if (a.leg2) {
      const name2 = a.leg2.name ? ` (${a.leg2.name})` : '';
      lines.push(`- Train 2:    ${a.leg2.trainNo}${name2} · leaves ${fmtClock(a.leg2.schedDep)}`);
    }
    lines.push(`- Miss Risk:  ${riskPct}% (checked at ${fmtClock(a.at)})`);
    lines.push('');
  }

  if (a.type !== 'RETRACT' && a.nextTrain) {
    lines.push('RECOMMENDED BACKUP (PLAN B)');
    lines.push(`- Train:      ${a.nextTrain.trainNo} (${a.nextTrain.name})`);
    lines.push(`- Departs:    ${fmtClock(a.nextTrain.dep)} from ${station} -> arrives ${a.nextTrain.to} at ${fmtClock(a.nextTrain.arr)}`);
    if (typeof a.decideBy === 'number') {
      lines.push(`- Decide by:  ${fmtClock(a.decideBy)}`);
    }
    lines.push('');
  }

  lines.push(`Trip ID: ${a.tripId}`);
  return { subject, body: lines.join('\n') };
}

export class SnsNotifier implements Notifier {
  private sns = new SNSClient({});
  constructor(private topicArn: string) {}

  async send(a: AlertDecided) {
    const contact = isEmail(a.contact) ? a.contact.toLowerCase() : a.contact;
    const { subject, body } = formatAlertEmail(a);
    // Topic: email subscribers, filtered to their own contact.
    await this.sns.send(
      new PublishCommand({
        TopicArn: this.topicArn,
        Subject: subject,
        Message: body,
        MessageAttributes: {
          contact: { DataType: 'String', StringValue: contact || 'none' },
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
    const email = contact.trim().toLowerCase();
    let token: string | undefined;
    do {
      const r = await this.sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: this.topicArn, NextToken: token }));
      if (r.Subscriptions?.some((s) => s.Protocol === 'email' && s.Endpoint?.toLowerCase() === email)) return;
      token = r.NextToken;
    } while (token);
    await this.sns.send(
      new SubscribeCommand({
        TopicArn: this.topicArn,
        Protocol: 'email',
        Endpoint: email,
        Attributes: { FilterPolicy: JSON.stringify({ contact: [email] }) },
      }),
    );
  }
}
