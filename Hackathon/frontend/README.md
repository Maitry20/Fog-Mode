# Fog Mode frontend

React + TypeScript + Vite + Tailwind. The shared risk engine is in `src/sim/`. The backend Lambdas import it, so mock mode and live mode make the same decisions.

```
src/types.ts     contract with the backend (every field documented)
src/sim/         shared engine: model, rules, scenarios, replay, backups, backtest, validation
                 pure TypeScript: no DOM, no Node APIs, no clock or randomness
src/api/         FogApi interface, mock (in-browser) and live (HTTP) clients
src/scene/       the train-window hero on the home page, drawn live with WebGL2 (no video file, works offline)
src/pages/       setup, trip, backtest, 404
src/components/  risk meter, timeline, alert card, rescue plan, why panel, history, simulation panel
```

## Run

```bash
npm install
npm run dev
```

That starts mock mode on http://localhost:5173, with everything in the browser and no network.

```bash
npm test
```

Runs 39 tests: the engine, purity of `sim/`, the mock API, and the HTTP contract.

```bash
npm run build
```

Type-checks, then builds to `dist/`.

### Live mode, against a backend on your machine

```bash
cd ../backend && npm run local
```

Then, in a second terminal:

```bash
cd frontend && npx vite --mode live --port 5174
```

`--mode live` reads `.env.live`: `VITE_API_MODE=live`, `VITE_API_BASE=http://localhost:8787`. The backend must first be updated to the new contract: see `BACKEND_NOTE.md`.

### Environment variables

| Variable | Values | Default |
|---|---|---|
| `VITE_API_MODE` | `mock` or `live` | `mock` |
| `VITE_API_BASE` | backend URL, no trailing slash, e.g. `https://abc123.execute-api.ap-south-1.amazonaws.com` | – |

## Deploy on AWS Amplify

1. In Amplify Hosting, choose **New app** → **Host web app**, connect the repo, and set the app root to `frontend`.
2. Build settings:
   - build command: `npm run build`
   - output directory: `dist`
3. Environment variables: set `VITE_API_MODE=live` and `VITE_API_BASE=<the backend's ApiBase output>`.
4. Add a rewrite so links like `/trip/t_abc` work when opened directly. Under **Rewrites and redirects**, add:
   - source: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - target: `/index.html`
   - type: `200 (Rewrite)`
5. Send the Amplify URL to the backend owner so they can set `AllowedOrigin` (CORS).

## Demo day fallback

- If the live server stops answering, the trip page shows **"Can't reach the Fog Mode server"** after three failed polls, with a **Switch to offline demo (mock)** button. That button recreates the same trip and scenario in the browser and carries on there. Use **Back to live server** in the header to return.
- A mock-only build always works with no network: `VITE_API_MODE=mock npm run build`. Fonts fall back to system fonts when offline.
- Mock trips are saved in the browser's localStorage, so a `/trip/...` link survives a reload on that machine.

## The 2-minute demo

**Demo mode** fills in the sample trip and starts the "Delay builds" scenario at 10×. Then:

| Step | Do | You'll see |
|---|---|---|
| 1 | Click **Demo mode** | Green, about 7 min of slack |
| 2 | Press **+** (5 min late) | Still green (about 24%), no alert |
| 3 | Press **+** (9 min late) | Red, alert with decide-by countdown and rescue plan |
| 4 | Press **S**, then click **60×** | "Feed silent"; after 10 sim min, "uncertainty growing", and the meter stays red |
| 5 | Press **R** | Two checks later: "Connection looks safe again" |
| 6 | Open **Why this alert?** | Delay, update age, platform-change range, slack, probability, rule |

**Keyboard shortcuts:**
- **+** / **−**: change the delay by 4 minutes
- **Space**: pause or resume
- **S**: the feed goes silent
- **R**: the train recovers

All stations and timetables are sample data, not live railway data.
