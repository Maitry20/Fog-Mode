# Troubleshooting & Demo-Day Checklist

## Common Issues

### 1. SNS Email Not Arriving
- **Unconfirmed subscription:** AWS SNS never delivers email until the recipient clicks the **Confirm subscription** link sent by AWS. Confirm the demo email address the day before the demo.
- Note that `ApiFunction` subscribes email contacts with a `contact` FilterPolicy—make sure the email address on the trip matches the confirmed subscriber email (or subscribe an unfiltered topic email for demo fallback).
- Check spam/junk folders for the AWS Notifications confirmation email.

### 2. SMS Not Arriving
- **AWS SNS SMS Sandbox & Indian sender registration (TRAI/DLT):** New AWS accounts start in the SNS SMS sandbox (only verified destination numbers work) and India (`+91`) requires DLT entity/template registration for production SMS.
- **Workaround:** Always use **email as the primary demo contact**; treat SMS as best-effort only.

### 3. CORS Errors in Browser
- Open browser DevTools -> Console / Network tab and check the failing preflight `OPTIONS` or response headers.
- Verify `AllowedOrigin` matches the exact frontend origin (scheme + host + port, no trailing slash), or keep `AllowedOrigin='*'` during testing and tighten it to the Amplify URL once hosted.

### 4. Region Mismatch
- Ensure your AWS CLI default region, `samconfig.toml` region, CloudWatch log checks, and `VITE_API_BASE` URL all point to the **same** AWS region (for example, `ap-south-1`).

### 5. Lambda Cold Starts During Live Demo
- Node.js Lambdas that have been idle for several minutes can take 300–800 ms on first invocation.
- **Fix:** Run `Hackathon/backend/scripts/smoke.sh <ApiBase>` or open the frontend 2–3 minutes before going on stage to warm all Lambdas.

### 6. EventBridge Rule Pattern Mismatches
- Custom bus rules in `Hackathon/backend/template.yaml` require exact matches:
  - `DelayReported`: `source: ["fogmode.feed"]`, `detail-type: ["DelayReported"]`
  - `AlertDecided`: `source: ["fogmode.engine"]`, `detail-type: ["AlertDecided"]`
- Verify the rules are attached to `<stack>-bus` (not `default`).

### 7. Missing Env Vars or IAM Permissions
- Every Lambda fails fast if `TABLE_NAME`, `BUS_NAME`, or `TOPIC_ARN` is missing (`Missing env ...`).
- If you see `AccessDeniedException`, verify `Hackathon/backend/template.yaml` policies:
  - `ApiFunction`: DynamoDB CRUD + `gsi1`, `events:PutEvents`, `sns:Subscribe` / `sns:ListSubscriptionsByTopic`
  - `TickFunction`: DynamoDB CRUD + `gsi1`, `events:PutEvents`
  - `IngestFunction`: DynamoDB CRUD
  - `NotifyFunction`: `dynamodb:PutItem` on table, `sns:Publish` on topic + region-scoped `sns:Publish` for SMS

### 8. Scheduler Timing vs Sim Speed
- In live mode, the sim clock runs up to **60x** (1 simulated minute per real second), while EventBridge Scheduler triggers `TickFunction` once every **1 real minute** (60 simulated minutes per tick).
- With the app open, `GET /trips/{id}/state` advances every second; with the app closed, `TickFunction` catches all alerts crossed during that window on the next minute tick.

---

## Demo-Day Checklist
- [ ] CloudFormation stack `fog-mode` deployed cleanly in the target region
- [ ] `curl <ApiBase>/stations` returns HTTP `200` with the stations list
- [ ] `Hackathon/frontend/.env.local` set (`VITE_API_MODE=live`, `VITE_API_BASE=<ApiBase>`) and the UI status pill reads **"Simulated feed"**
- [ ] Demo email address confirmed on the SNS topic and at least one test alert received in inbox
- [ ] All four scenarios (`brief`, `fog-gap`, `flip-flop`, `ontime`) run once end-to-end on the deployed stack
- [ ] Mock mode (`VITE_API_MODE=mock`) tested and ready as an instant offline fallback
