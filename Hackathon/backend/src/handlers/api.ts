// API Gateway HTTP API → this Lambda. Routes: see frontend/API_CONTRACT.md.
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { route } from '../core/router';
import { service } from './deps';

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  const raw = event.body && event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const res = await route(service(), event.requestContext.http.method, event.rawPath, raw ?? null);
  return {
    statusCode: res.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: res.body === undefined ? '' : JSON.stringify(res.body),
  };
}
