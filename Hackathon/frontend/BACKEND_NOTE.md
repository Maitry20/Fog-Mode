# Note for the backend owner

The frontend was rebuilt against a new contract. **`backend/` was not touched, so it won't compile until these changes are made.** The current backend imports old names from `frontend/src/sim`, which no longer exist.

## What changed

1. **Types** (`frontend/src/types.ts`):
   - `Station`: `{ id, name, platformChange: { min, typical, max }, note }`
   - `Leg`: `{ trainNo, name?, from, to, schedDep, schedArr }`
   - `TripInput`: `{ leg1, leg2, stationId, traveller: { needsExtraTime }, fogMode, leadTimeMin, contact }`
   - `Scenario`: `'brief' | 'fog-gap' | 'flip-flop' | 'ontime'` (was `on-time`)
   - `TripState`: new shape. The UI reads `level`, `pMiss`, `slackMin`, `why`, `alerts`, `log`, `nextTrain`, `backups`, `decideBy` and the rest.
   - `AlertEvent`: `{ key, type: 'ALERT' | 'RETRACT', message, at, pMiss, rule }`. The old `ALL_CLEAR`, `UPDATE` and `MISSED` types are now `ALERT` or `RETRACT`, with a `rule`.
   - `BacktestRow`: `falseAlarmRate`, `missedConnectionRate`, `alertsPerJourney`, `mixedSignalsPerJourney`, `avgLeadMin`.
2. **Engine entry point:** `replay(trip, scenario, injections, now, meta)` replaces the `Simulation` class. It is stateless: store the injections and call it. See `API_CONTRACT.md` → "How the backend computes state".
3. **Injections** replace "delay reports":
   - `{ kind: 'report', at, leg, delayMin }`
   - `{ kind: 'silence', at }`
4. **New control action:** `silence` ("feed goes silent" demo button). This is the one addition to the HTTP contract. The spec listed only pause, resume and restart.
5. **Speeds** are now `1, 10, 60`. The backend allowed `1, 30, 60, 120, 300`.
6. **Alert keys** are `"<run>:e<n>"`, where n counts alerts only. They come from the engine, so the backend no longer builds them.
7. **Validation:** use `validateTrip` from `frontend/src/sim/validate.ts`. It returns an `ApiError` (`{ error, field }`) or null. Send that as the 400 body.
8. **Errors:** every 4xx/5xx body should be `{ error, field? }`.
9. **Notifications:** each new `AlertEvent` goes to EventBridge, then SNS as before, deduped on `key`. Treat a `RETRACT` like the old `ALL_CLEAR`.
10. **CORS:** once the frontend is on Amplify, set `AllowedOrigin` to its URL.

## Reference

`frontend/src/api/mock.ts` is a complete in-browser version of the backend (about 150 lines), with a matching test, `src/api/mock.test.ts`. `src/api/live.test.ts` shows the exact requests the frontend sends.
