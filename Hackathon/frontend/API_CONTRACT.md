# Fog Mode API contract

The types are in [`src/types.ts`](src/types.ts), where every field is documented. That file is the contract. The backend should import it, not copy it.

All times are integers: minutes since midnight on the sim clock (06:30 = 390).

| Call | Body | Success | Returns |
|---|---|---|---|
| `GET /stations` | – | 200 | `Station[]` |
| `POST /trips` | `TripInput` | 201 | `{ tripId }` |
| `GET /trips/{id}/state` | – | 200 | `TripState` |
| `POST /sim/{id}/start` | `{ scenario, speed }` | 204 | – |
| `POST /sim/{id}/control` | `{ action, speed? }` | 204 | – |
| `POST /sim/{id}/report` | `{ leg, delayMin }` | 202 | – |
| `GET /backtest` | – | 200 | `BacktestResult` |

### Real trains (optional)

Only when the backend has `RAILRADAR_API_KEY`. The key stays in the backend.

| Call | Success | Returns |
|---|---|---|
| `GET /live` | 200 | `{ available }` |
| `GET /stations/{station}/board` | 200 | `BoardTrain[]`, about the next 8 hours |
| `GET /trains/{number}/at/{station}` | 200 | `TrainInfo` |
| `POST /live/{id}/start` | 204 | – |

`start` follows both trains on the real clock (IST, speed 1). `TripState.live` is then set, and the `/sim` calls return 400 for that trip. Reports arrive as `DelayReported` events with `live: true`. A live trip's train has arrived only when the feed says so. `replay` gets the real later trains as `services`, so no sample train is ever suggested.

- `scenario`: `brief` · `fog-gap` · `flip-flop` · `ontime`
- `speed`: `1` · `10` · `60` (sim minutes per real minute)
- `action`: `pause` · `resume` · `restart` · `silence`
- `delayMin` is absolute. The UI turns "+4" into an absolute value before sending.
- Errors: 4xx/5xx with `ApiError` `{ error, field? }`. `error` is shown to the user as-is, so keep it friendly. Unknown trip → 404.
- CORS must allow the Amplify origin (or `*`).

## How the backend computes state

Use the shared engine. Don't re-implement it.

```ts
import { replay, watchStart, watchEnd } from '../frontend/src/sim/engine';
import { validateTrip } from '../frontend/src/sim/validate';
import { STATIONS } from '../frontend/src/sim/data';
import { runBacktest } from '../frontend/src/sim/backtest';
```

Store per trip: `input`, `scenario`, `injections: Injection[]` (in arrival order), `run`, `running`, `speed`, `anchorReal`, `anchorClock`.

- **Clock:** `clock = running ? anchorClock + floor(elapsedRealMinutes × speed) : anchorClock`, capped at `watchEnd(input, scenario)`.
- **State:** `replay(input, scenario, injections, clock, { tripId, run, running, speed })`. It is deterministic and takes about 1 ms.
- **start:** set `scenario` and `speed`; clear `injections`; add 1 to `run` if a scenario was already set; set `anchorClock = watchStart(input, scenario)`; set `running = true`.
- **control:** first re-anchor the clock to now.
  - `pause` / `resume`: set `running`.
  - `restart`: clear `injections`, add 1 to `run`, set `anchorClock = watchStart(...)`.
  - `silence`: push `{ kind: 'silence', at: clock }`.
  - If `speed` is given, store it.
- **report:** re-anchor, then push `{ kind: 'report', at: clock, leg, delayMin }`.
- **Alerts:** `state.alerts` lists every message so far. Send the ones whose `key` hasn't been sent yet, and dedupe on `key` (`"<run>:e<n>"`).
- **Finished:** when `state.finished`, set `running = false`.

`src/api/mock.ts` does exactly this in the browser. Use it as the reference implementation.
