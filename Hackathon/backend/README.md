# Fog Mode backend

A serverless backend for Fog Mode on **EventBridge, Lambda, DynamoDB and SNS**, plus API Gateway so the frontend can reach it. It implements every endpoint in [`../frontend/API_CONTRACT.md`](../frontend/API_CONTRACT.md).

The risk model, alert rules and simulated train feed are **not copied**. The Lambdas import the same files the frontend's mock mode runs (`../frontend/src/sim/*`), so the demo behaves the same in mock and live mode. A test checks this.

## How it works

```
                 ┌──────────── API Gateway (HTTP API) ────────────┐
 Frontend ──────▶│ ApiFunction                                     │
 (polls 1/s)     │  GET  /stations  /backtest  /trips/{id}/state   │
                 │  POST /trips  /sim/{id}/start|control|report    │
                 └───┬──────────────────────┬──────────────────────┘
                     │ read/write           │ POST /report → "DelayReported"
                     ▼                      ▼
               ┌──────────┐        ┌──────────────────┐   rule   ┌────────────────┐
               │ DynamoDB │◀───────│ EventBridge bus  │─────────▶│ IngestFunction │──▶ DynamoDB
               │  trips,  │        │ fogmode-…-bus    │          └────────────────┘
               │  alerts  │        │                  │   rule   ┌────────────────┐
               └──────────┘        │ "AlertDecided" ──┼─────────▶│ NotifyFunction │──▶ SNS ──▶ email / SMS
                     ▲             └──────────────────┘          │ (de-dupe first)│
                     │                      ▲                    └────────────────┘
 EventBridge         │                      │ new alerts
 Scheduler ──▶ TickFunction ── advances every running trip once a minute
 rate(1 minute)
```

**One check per sim minute.** A trip's sim clock runs from its anchor (`anchorClock` + elapsed real time × speed). Each time a trip is read, the engine replays the scripted feed plus any reported delays up to "now". This happens on `GET /state` and on the scheduler tick. Replaying takes about 1 ms and makes the result deterministic, so the browser mock and the Lambda always agree.

**Alerts go out exactly once.** When the engine decides to send (ALERT / UPDATE / ALL_CLEAR / MISSED), the API or tick Lambda publishes `AlertDecided` to EventBridge. The notify Lambda writes `ALERT#<run>:<event>` to DynamoDB with a conditional put, and publishes to SNS only if that write succeeds. The UI and the scheduler can both spot the same alert without double-sending.

**Alerts reach the traveller with no UI open.** The scheduler tick advances every running trip once a minute.

**Delay reports are events.** `POST /sim/{id}/report` puts `DelayReported` on the bus, and the ingest Lambda stores it. A real train-feed adapter would publish the same event.

## Real trains (RailRadar)

Put a [RailRadar](https://railradar.in/pricing) key in `backend/.env.local` as `RAILRADAR_API_KEY=...` (git ignores the file) and run `npm run local`. On AWS, pass it at deploy time as the `RailRadarApiKey` parameter. Without a key everything else works and the live buttons are hidden.

`src/adapters/railradar.ts` is the only file that talks to RailRadar. The tick checks each live trip's two trains every 5 minutes (every 15 while the first train is over an hour away) and publishes `DelayReported`, so live and simulated reports take the same path. The free plan allows 500 requests a month: opening a station's trains costs 1, choosing a train 1 to 2, and watching a trip about 25.

## Files

| Path | What |
|---|---|
| `template.yaml` | SAM template: table, bus, topic, 4 Lambdas, HTTP API, schedule |
| `src/core/trips.ts` | `TripService`: every endpoint, replay, alert hand-off, tick |
| `src/core/router.ts` | HTTP routes → service (shared by Lambda and local server) |
| `src/core/ports.ts` | `Store` / `Bus` / `Notifier` interfaces and record shapes |
| `src/adapters/aws.ts` | DynamoDB, EventBridge and SNS implementations |
| `src/adapters/memory.ts` | In-memory versions for tests and local runs |
| `src/handlers/api.ts` | API Gateway Lambda |
| `src/handlers/events.ts` | `tick` (Scheduler), `ingest` (DelayReported), `notify` (AlertDecided) |
| `src/local/server.ts` | Whole backend on localhost:8787, no AWS needed |
| `test/contract.test.ts` | 9 tests: contract, parity with frontend engine, de-dupe, pause/resume/restart, scheduler-only delivery |
| `../frontend/src/sim/` | The shared engine: risk model, alert rules, scenarios, backtest |

## Run it locally first (no AWS)

```bash
cd backend
npm install
npm test
npm run local
```

Then, in a second terminal, run the frontend against it:

```bash
cd frontend
npx vite --mode live --port 5174
```

Open http://localhost:5174. The pill should say "Simulated feed" without "· local". Alerts print in the backend terminal as `SNS -> …`.

## Deploy to AWS

You need the AWS CLI with credentials, the [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) (`brew install aws-sam-cli`), and Node 22+.

```bash
cd backend
npm install
npm run deploy
```

`npm run deploy` builds the bundles into `dist/` and runs `sam deploy --guided`. Suggested answers:
- **Stack name:** `fog-mode`
- **Region:** `ap-south-1`, or whichever region the hackathon account uses
- **AllowedOrigin:** `*` for now. Later, set it to the Amplify URL.
- **"ApiFunction has no authentication. Is this okay?"** `y`
- **Save arguments to samconfig.toml:** `y`. After that, redeploy with `npm run build && sam deploy`.

The stack outputs `ApiBase`. Put it in `frontend/.env.local`:

```
VITE_API_MODE=live
VITE_API_BASE=<ApiBase output>
```

Smoke test:

```bash
curl <ApiBase>/stations
```

### Getting alerts on a phone

- **Email (recommended for the demo):** enter an email address in the trip's "Alerts to" field. The first time, SNS sends a confirmation email, and the link in it must be clicked. That address then receives its own alerts (the subscription filters on `contact`). Do this before the demo.
- **SMS:** enter the number in E.164 format, for example `+9198xxxxxxxx`. New AWS accounts are in the SNS SMS sandbox, so first add and verify the number under SNS console → Text messaging (SMS) → Sandbox destination phone numbers. SMS to Indian numbers can also need a sender ID or DLT registration and may not deliver. Test it a day early, and keep email as the backup.

### Clean up

```bash
sam delete --stack-name fog-mode
```

## DynamoDB layout (single table)

| pk | sk | Holds |
|---|---|---|
| `TRIP#<id>` | `META` | Trip input, scenario, `runId`, `running`, `speed`, `anchorRealMs`, `anchorClock`, `injections[]` (reported delays), `emitted` (alert keys already published) |
| `TRIP#<id>` | `ALERT#<run>:<event>` | One row per alert actually sent (type, message, sim time, risk, sentAt). This is the de-dupe guard and the alert log. |

`gsi1` is a sparse index on `gsi1pk = RUNNING`, which the tick queries. `expiresAt` is a TTL of 24 h.

## Event shapes (bus `<stack>-bus`)

```jsonc
// source: fogmode.feed, detail-type: DelayReported
{ "tripId": "t_…", "leg": 1, "delayMin": 12 }

// source: fogmode.engine, detail-type: AlertDecided
{ "tripId": "t_…", "key": "1:e14", "type": "ALERT", "message": "Your connection at Kota Jn is at risk (62%). Next service: the 07:15 to Vadodara.", "at": 366, "pMiss": 0.62, "contact": "rider@example.com" }
```

## Changing the model

Edit `../frontend/src/sim/` (settings are in `TH` in `model.ts`), then run `npm test` here, rebuild, and redeploy. Never fork the logic into the backend: the parity test will catch drift.

## What has and hasn't been tested

- **Tested:** all 9 tests pass, with in-memory adapters. The bundled API Lambda answers sample API Gateway events. The frontend in live mode was driven against `npm run local` and sent each alert exactly once.
- **Not yet tested:** this has not been deployed to AWS. The DynamoDB, EventBridge and SNS adapters (`src/adapters/aws.ts`) and the SAM template have only been type-checked, not run against real AWS. Deploy early, and watch CloudWatch logs for `tick`, `alert sent` and `duplicate skipped`.
