#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:5000}"
BASE_URL="${BASE_URL%/}"
API_URL="${BASE_URL}/api"
HTTP_STATUS=""
HTTP_BODY=""
TOKEN=""

fail() {
  printf 'FAIL: %s\n' "$1" >&2
  exit 1
}

request() {
  local method="$1"
  local path="$2"
  local payload=""
  if (( $# >= 3 )); then
    payload="$3"
    shift 3
  else
    shift 2
  fi

  local args=(--silent --show-error --request "$method" --header 'Accept: application/json')
  if [[ -n "$payload" ]]; then
    args+=(--header 'Content-Type: application/json' --data "$payload")
  fi
  if [[ -n "$TOKEN" ]]; then
    args+=(--header "Authorization: Bearer ${TOKEN}")
  fi
  args+=("$@")

  local response
  response="$(curl "${args[@]}" --write-out $'\n%{http_code}' "${API_URL}${path}")" || fail "curl request failed for ${method} ${path}"
  HTTP_STATUS="${response##*$'\n'}"
  HTTP_BODY="${response%$'\n'*}"
}

expect_status() {
  local expected="$1"
  local description="$2"
  [[ "$HTTP_STATUS" == "$expected" ]] || fail "${description}: expected HTTP ${expected}, got ${HTTP_STATUS}"
  printf 'OK: %s\n' "$description"
}

json_value() {
  local property_path="$1"
  node -e '
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (part) => { input += part; });
    process.stdin.on("end", () => {
      try {
        const path = process.argv[1].split(".");
        let value = JSON.parse(input);
        for (const key of path) value = value?.[key];
        if (value === undefined || value === null) process.exitCode = 1;
        else process.stdout.write(typeof value === "object" ? JSON.stringify(value) : String(value));
      } catch {
        process.exitCode = 1;
      }
    });
  ' "$property_path" <<<"$HTTP_BODY"
}

assert_json_value() {
  local property_path="$1"
  local expected="$2"
  local actual
  actual="$(json_value "$property_path")" || fail "response missing ${property_path}"
  [[ "$actual" == "$expected" ]] || fail "${property_path}: expected ${expected}, got ${actual}"
}

# Keep generated numbers private: this script never prints request bodies or tokens.
suffix="$(date +%s | tail -c 6)$$"
user_phone="+2519${suffix}"
contact_phone="+2517${suffix}"
pin='4826'

request GET /health
expect_status 200 'health endpoint responds'

request POST /auth/register "$(printf '{"phone":"%s","pin":"%s","language":"en"}' "$user_phone" "$pin")"
expect_status 201 'register user'
TOKEN="$(json_value token)" || fail 'registration response did not include a token'

for attempt in 1 2 3 4; do
  request POST /auth/login "$(printf '{"phone":"%s","pin":"0000"}' "$user_phone")"
  expect_status 401 "reject wrong PIN attempt ${attempt}"
done
request POST /auth/login "$(printf '{"phone":"%s","pin":"0000"}' "$user_phone")"
expect_status 429 'lock account after five wrong PIN attempts'
assert_json_value error.code LOCKED

request POST /contacts "$(printf '{"name":"Smoke Contact","phone":"%s"}' "$contact_phone")"
expect_status 201 'add contact'
contact_id="$(json_value id)" || fail 'contact response did not include an id'

request GET /escalation
expect_status 200 'read initial escalation settings'
assert_json_value configured false

request PUT /escalation '{"firstContact":"contacts","policeOptIn":false,"graceMinutes":5}'
expect_status 200 'save escalation settings'
assert_json_value configured true

request POST "/contacts/${contact_id}/accept"
expect_status 200 'accept contact for the alert simulation'

alert_payload="$(printf '{"recipientIds":["%s"],"includeResponder":false}' "$contact_id")"
request POST /alerts "$alert_payload" --header 'x-sim-fail: true'
expect_status 201 'send alert with SIM_FAIL enabled'
assert_json_value status failed
assert_json_value recipients.0.simulated true

request POST /alerts "$alert_payload" --header 'x-sim-fail: false'
expect_status 201 'send alert with SIM_FAIL disabled'
assert_json_value status sent
assert_json_value recipients.0.simulated true

request GET /services
expect_status 200 'list services for referral'
service_id="$(json_value 0.id)" || fail 'no services are available; seed the service directory before running this smoke flow'
referral_payload="$(printf '{"serviceId":"%s","consent":{"shareFields":[],"anonymous":true},"contactChannel":"none"}' "$service_id")"
request POST /referrals "$referral_payload"
expect_status 201 'create anonymous referral'
referral_id="$(json_value id)" || fail 'referral response did not include an id'

request POST /reports '{"category":"other","contactChannel":"none"}'
expect_status 201 'file anonymous report'
case_code="$(json_value caseCode)" || fail 'report response did not include a case code'

request GET "/reports/${case_code}"
expect_status 200 'look up report status by case code'
assert_json_value status submitted

request POST "/referrals/${referral_id}/withdraw"
expect_status 200 'withdraw referral consent'
assert_json_value status withdrawn

request GET /analytics/referrals
expect_status 200 'fetch referral analytics'
assert_json_value sample true

printf 'Smoke flow completed successfully.\n'
