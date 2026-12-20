#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "Usage: $0 <API_BASE>" >&2
  exit 1
fi

API_BASE="${1%/}"
PASSED=0
FAILED=0

pass() {
  echo "[PASS] $1"
  PASSED=$((PASSED + 1))
}

fail() {
  echo "[FAIL] $1" >&2
  FAILED=$((FAILED + 1))
}

echo "Running Fog Mode smoke checks against: ${API_BASE}"

# 1. GET /stations
STATIONS_RESP="$(curl -sS -w "\n%{http_code}" "${API_BASE}/stations" || true)"
STATIONS_CODE="$(echo "$STATIONS_RESP" | tail -n1)"
STATIONS_BODY="$(echo "$STATIONS_RESP" | sed '$d')"

if [[ "$STATIONS_CODE" == "200" ]]; then
  STATION_COUNT="$(node -e '
    try {
      const data = JSON.parse(process.argv[1]);
      console.log(Array.isArray(data) ? data.length : 0);
    } catch { console.log(0); }
  ' "$STATIONS_BODY")"
  if [[ "$STATION_COUNT" -ge 5 ]]; then
    pass "GET /stations returned HTTP 200 with ${STATION_COUNT} stations"
  else
    fail "GET /stations returned HTTP 200 but station count was ${STATION_COUNT} (expected >= 5)"
  fi
else
  fail "GET /stations returned HTTP ${STATIONS_CODE}"
fi

# 2. POST /trips (matches TripInput in frontend/src/types.ts)
CREATE_PAYLOAD='{
  "leg1": {
    "trainNo": "12903",
    "name": "Nizamuddin-Kota Express",
    "from": "Hazrat Nizamuddin",
    "to": "Kota Jn",
    "schedDep": 70,
    "schedArr": 390
  },
  "leg2": {
    "trainNo": "19019",
    "name": "Kota-Vadodara Express",
    "from": "Kota Jn",
    "to": "Vadodara Jn",
    "schedDep": 406,
    "schedArr": 800
  },
  "stationId": "KOTA",
  "traveller": { "needsExtraTime": false },
  "fogMode": false,
  "leadTimeMin": 15,
  "contact": "smoke@example.com"
}'

CREATE_RESP="$(curl -sS -w "\n%{http_code}" -X POST "${API_BASE}/trips" \
  -H 'Content-Type: application/json' \
  -d "$CREATE_PAYLOAD" || true)"
CREATE_CODE="$(echo "$CREATE_RESP" | tail -n1)"
CREATE_BODY="$(echo "$CREATE_RESP" | sed '$d')"

TRIP_ID="$(node -e '
  try {
    const data = JSON.parse(process.argv[1]);
    console.log(data.tripId || "");
  } catch { console.log(""); }
' "$CREATE_BODY")"

if [[ "$CREATE_CODE" == "201" && -n "$TRIP_ID" ]]; then
  pass "POST /trips returned HTTP 201 (tripId=${TRIP_ID})"
else
  fail "POST /trips failed (HTTP ${CREATE_CODE}, body=${CREATE_BODY})"
fi

# 3. POST /sim/{id}/start (brief) + poll GET /trips/{id}/state
if [[ -n "$TRIP_ID" ]]; then
  START_CODE="$(curl -sS -o /dev/null -w "%{http_code}" -X POST "${API_BASE}/sim/${TRIP_ID}/start" \
    -H 'Content-Type: application/json' \
    -d '{"scenario":"brief","speed":60}' || true)"

  if [[ "$START_CODE" == "204" ]]; then
    pass "POST /sim/${TRIP_ID}/start (brief) returned HTTP 204"
  else
    fail "POST /sim/${TRIP_ID}/start returned HTTP ${START_CODE}"
  fi

  sleep 2

  STATE_RESP="$(curl -sS -w "\n%{http_code}" "${API_BASE}/trips/${TRIP_ID}/state" || true)"
  STATE_CODE="$(echo "$STATE_RESP" | tail -n1)"
  STATE_BODY="$(echo "$STATE_RESP" | sed '$d')"

  if [[ "$STATE_CODE" == "200" && -n "$STATE_BODY" ]]; then
    pass "GET /trips/${TRIP_ID}/state returned HTTP 200"
  else
    fail "GET /trips/${TRIP_ID}/state failed (HTTP ${STATE_CODE})"
  fi
fi

echo "---"
echo "Summary: ${PASSED} passed, ${FAILED} failed"

if [[ "$FAILED" -gt 0 ]]; then
  exit 1
fi
