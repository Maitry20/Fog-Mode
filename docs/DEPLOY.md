# Deploying Fog Mode Backend (AWS SAM)

## 1. Prerequisites
- **AWS CLI** installed and signed in to the target AWS account
- **AWS SAM CLI** installed (`sam --version`)
- **Node.js 22+** and `npm` installed (`node -v`)
- **IAM permissions** on the deploying AWS role/user for:
  - CloudFormation
  - IAM (creating Lambda execution roles and Scheduler role)
  - Lambda
  - DynamoDB
  - EventBridge & EventBridge Scheduler
  - SNS
  - API Gateway (HTTP API)

## 2. Verify Your AWS Account
Before building or deploying, verify the active AWS CLI account and region:

```bash
aws sts get-caller-identity
aws configure get region
```

Confirm `"Account"` matches your intended deployment account (`110836100897`).

## 3. Build the Backend Bundle
From `Hackathon/backend/`:

```bash
cd Hackathon/backend
npm install
npm test
npm run build
```

This bundles `src/handlers/api.ts` and `src/handlers/events.ts` with `esbuild` into `Hackathon/backend/dist/`.

## 4. Deploy with `sam deploy --guided`
Run inside `Hackathon/backend/`:

```bash
sam deploy --guided
```

Use these answers at the prompts:
- **Stack Name:** `fog-mode`
- **AWS Region:** your hackathon region (for example, `ap-south-1`)
- **Parameter AllowedOrigin:** `*` (for initial testing; tighten to your Amplify frontend URL later)
- **Confirm changes before deploy:** `Y`
- **Allow SAM CLI IAM role creation:** `Y`
- **Disable rollback:** `N`
- **ApiFunction has no authentication. Is this okay?:** `y` (accept the "no authentication" prompt for public API routes)
- **Save arguments to configuration file:** `Y` (writes `samconfig.toml`)
- **SAM configuration file / environment:** press `Enter` for defaults

Note the stack outputs printed at the end:
- `ApiBase`
- `TableName`
- `BusName`
- `TopicArn`

## 5. Point the Frontend to the Live API
Create or update `Hackathon/frontend/.env.local`:

```env
VITE_API_MODE=live
VITE_API_BASE=<ApiBase>
```

Replace `<ApiBase>` with the `ApiBase` CloudFormation output (no trailing slash).

## 6. Cleanup
To tear down all AWS resources created by the stack:

```bash
sam delete --stack-name fog-mode
```
