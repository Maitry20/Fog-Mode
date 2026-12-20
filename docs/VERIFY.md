# Link-by-Link Verification Guide

Run these checks in order after `sam deploy` completes. Replace `<ApiBase>`, `<TableName>`, `<BusName>`, and `<TopicArn>` with your stack outputs.

| Link | What to do | How to check | What success looks like |
| :--- | :--- | :--- | :--- |
| **1. API Gateway** | Call the stations endpoint | `curl -s <ApiBase>/stations \| jq .` | HTTP `200` returning a JSON array of stations (`KOTA`, `RTM`, `BRC`, `MTJ`, `NAD`, `SWM`) with platform-change times. |
| **2. DynamoDB** | Create a trip via `POST /trips` | Run `Hackathon/backend/scripts/smoke.sh <ApiBase>`, then query the table: `aws dynamodb get-item --table-name <TableName> --key '{"pk":{"S":"TRIP#<id>"},"sk":{"S":"META"}}'` | HTTP `201` with `{ "tripId": "..." }`, and the `META` item exists in `<TableName>` with `expiresAt` TTL set. |
| **3. EventBridge (`DelayReported`)** | Start a sim and report a delay via `POST /sim/<id>/report` | `curl -X POST <ApiBase>/sim/<id>/report -H 'Content-Type: application/json' -d '{"leg":1,"delayMin":12}'` then inspect `IngestFunction` CloudWatch logs (`sam logs -n IngestFunction --stack-name fog-mode`) | HTTP `202` immediately, and `IngestFunction` logs show `delay ingested` with `{ tripId, leg: 1, delayMin: 12 }`, followed by updated `delayMin` in `GET /trips/<id>/state`. |
| **4. EventBridge Scheduler (`TickFunction`)** | Leave a trip running with the browser closed for 1–2 minutes | Inspect `TickFunction` CloudWatch logs (`sam logs -n TickFunction --stack-name fog-mode --tail`) | A `tick` log line appears once per minute even with no frontend polling. |
| **5. SNS Delivery (`NotifyFunction`)** | Trigger an alert on a trip using a confirmed demo email | Check the demo email inbox and inspect `NotifyFunction` CloudWatch logs (`sam logs -n NotifyFunction --stack-name fog-mode`) | Email arrives in the inbox and `NotifyFunction` logs show `alert sent` with the alert key and type. |
| **6. Exactly-Once De-dupe** | Keep the frontend open polling `/state` while the 1-minute Scheduler runs over an alert boundary | Check inbox count and inspect `NotifyFunction` CloudWatch logs | Exactly **one** email is received for that alert key, and `NotifyFunction` logs show `duplicate skipped` for the overlapping event. |
