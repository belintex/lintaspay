#!/usr/bin/env bash
# End-to-end smoke test against a running instance. Requires curl and jq.
#
#   BASE_URL=http://localhost:3000 ./scripts/smoke-test.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
PASS=0
FAIL=0

check() {
  local label="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    printf '  PASS  %-58s %s\n' "$label" "$actual"
    PASS=$((PASS + 1))
  else
    printf '  FAIL  %-58s expected %s, got %s\n' "$label" "$expected" "$actual"
    FAIL=$((FAIL + 1))
  fi
}

login() {
  curl -s -X POST "$BASE_URL/auth/login" \
    -H 'Content-Type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"$2\"}"
}

echo "== health =="
check "GET /health" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/health")"

echo "== auth =="
OPERATOR=$(login operator operator123)
ADMIN=$(login admin admin123)
SUPERADMIN=$(login superadmin superadmin123)

OP_TOKEN=$(echo "$OPERATOR" | jq -r .data.access_token)
ADMIN_TOKEN=$(echo "$ADMIN" | jq -r .data.access_token)
SUPER_TOKEN=$(echo "$SUPERADMIN" | jq -r .data.access_token)
OP_REFRESH=$(echo "$OPERATOR" | jq -r .data.refresh_token)

check "login returns access token" true "$(echo "$OPERATOR" | jq -r '.data.access_token != null')"
check "login with wrong password" 401 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/auth/login" \
    -H 'Content-Type: application/json' -d '{"username":"admin","password":"nope"}')"
check "protected route without token" 401 \
  "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/disbursements")"

REFRESHED=$(curl -s -X POST "$BASE_URL/auth/refresh" -H 'Content-Type: application/json' \
  -d "{\"refresh_token\":\"$OP_REFRESH\"}")
NEW_REFRESH=$(echo "$REFRESHED" | jq -r .data.refresh_token)
check "refresh issues a new access token" true "$(echo "$REFRESHED" | jq -r '.data.access_token != null')"
check "reusing a rotated refresh token" 401 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/auth/refresh" \
    -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$OP_REFRESH\"}")"
check "logout" 200 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/auth/logout" \
    -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$NEW_REFRESH\"}")"
check "refresh after logout" 401 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/auth/refresh" \
    -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$NEW_REFRESH\"}")"

echo "== create and admin fee =="
CREATED=$(curl -s -X POST "$BASE_URL/disbursements" \
  -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
  -d '{"recipient_name":"Budi Santoso","account_number":"1234567890","bank_code":"BCA","amount":1250000,"note":"Pembayaran supplier"}')
DSB_ID=$(echo "$CREATED" | jq -r .data.id)
check "admin_fee below threshold" 2500 "$(echo "$CREATED" | jq -r .data.admin_fee)"
check "initial status" PENDING "$(echo "$CREATED" | jq -r .data.status)"
check "created_by from the token" operator "$(echo "$CREATED" | jq -r .data.created_by)"

BIG=$(curl -s -X POST "$BASE_URL/disbursements" \
  -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
  -d '{"recipient_name":"Siti Aminah","account_number":"999","bank_code":"BNI","amount":5000000}')
check "admin_fee at the threshold" 5000 "$(echo "$BIG" | jq -r .data.admin_fee)"

check "amount below the minimum" 400 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/disbursements" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
    -d '{"recipient_name":"X","account_number":"1","bank_code":"BCA","amount":9999}')"
check "non-integer amount" 400 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/disbursements" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
    -d '{"recipient_name":"X","account_number":"1","bank_code":"BCA","amount":10000.5}')"
check "missing required field" 422 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/disbursements" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
    -d '{"account_number":"1","bank_code":"BCA","amount":50000}')"

echo "== idempotency =="
KEY=$(cat /proc/sys/kernel/random/uuid)
BODY='{"recipient_name":"Idem Test","account_number":"555","bank_code":"BRI","amount":75000}'
FIRST=$(curl -s -X POST "$BASE_URL/disbursements" -H "Authorization: Bearer $OP_TOKEN" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" -d "$BODY")
sleep 0.4
SECOND_HEADERS=$(curl -s -D - -o /tmp/idem-second.json -X POST "$BASE_URL/disbursements" \
  -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $KEY" -d "$BODY")
check "replay returns the same id" "$(echo "$FIRST" | jq -r .data.id)" "$(jq -r .data.id /tmp/idem-second.json)"
check "replay sets X-Idempotent-Replayed" true \
  "$(echo "$SECOND_HEADERS" | grep -ci 'X-Idempotent-Replayed: true' | sed 's/^1$/true/;s/^0$/false/')"
check "same key with another payload" 422 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/disbursements" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
    -H "Idempotency-Key: $KEY" -d '{"recipient_name":"Other","account_number":"555","bank_code":"BRI","amount":75000}')"
check "malformed idempotency key" 400 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/disbursements" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' \
    -H 'Idempotency-Key: not-a-uuid' -d "$BODY")"

echo "== rbac =="
check "operator may not change a status" 403 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/disbursements/$DSB_ID/status" \
    -H "Authorization: Bearer $OP_TOKEN" -H 'Content-Type: application/json' -d '{"status":"APPROVED"}')"
check "operator may not read audit logs" 403 \
  "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/audit-logs" -H "Authorization: Bearer $OP_TOKEN")"
check "admin may not delete" 403 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE_URL/disbursements/$DSB_ID" \
    -H "Authorization: Bearer $ADMIN_TOKEN")"

echo "== concurrent approval =="
RACE=$(curl -s -X POST "$BASE_URL/disbursements" -H "Authorization: Bearer $OP_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"recipient_name":"Race Target","account_number":"777","bank_code":"BCA","amount":20000}' | jq -r .data.id)

for i in 1 2 3 4 5 6; do
  curl -s -o "/tmp/race-$i.json" -w '%{http_code}\n' -X PATCH "$BASE_URL/disbursements/$RACE/status" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
    -d '{"status":"APPROVED","note":"concurrent"}' > "/tmp/race-$i.code" &
done
wait

WINNERS=0
LOSERS=0
for i in 1 2 3 4 5 6; do
  case "$(tr -d '[:space:]' < "/tmp/race-$i.code")" in
    200) WINNERS=$((WINNERS + 1)) ;;
    409) LOSERS=$((LOSERS + 1)) ;;
  esac
done
rm -f /tmp/race-*.code /tmp/race-*.json
check "exactly one concurrent approval wins" 1 "$WINNERS"
check "the other five get 409" 5 "$LOSERS"
check "re-approving afterwards" 409 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/disbursements/$RACE/status" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"status":"REJECTED"}')"

echo "== status update and soft delete =="
APPROVED=$(curl -s -X PATCH "$BASE_URL/disbursements/$DSB_ID/status" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"APPROVED","note":"Sudah diverifikasi"}')
check "approved_by from the token" admin "$(echo "$APPROVED" | jq -r .data.approved_by)"
check "invalid target status" 422 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/disbursements/$DSB_ID/status" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"status":"PENDING"}')"
check "unknown id" 404 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/disbursements/$(cat /proc/sys/kernel/random/uuid)/status" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"status":"APPROVED"}')"
check "malformed id" 422 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/disbursements/not-a-uuid/status" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"status":"APPROVED"}')"

check "deleting a finalized disbursement" 409 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE_URL/disbursements/$DSB_ID" \
    -H "Authorization: Bearer $SUPER_TOKEN")"

TO_DELETE=$(curl -s -X POST "$BASE_URL/disbursements" -H "Authorization: Bearer $OP_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"recipient_name":"Delete Me","account_number":"321","bank_code":"BCA","amount":15000}' | jq -r .data.id)
check "superadmin soft deletes a PENDING row" 200 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE_URL/disbursements/$TO_DELETE" \
    -H "Authorization: Bearer $SUPER_TOKEN")"
check "a soft deleted row is no longer readable" 404 \
  "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/disbursements/$TO_DELETE" \
    -H "Authorization: Bearer $SUPER_TOKEN")"

echo "== listing =="
LIST=$(curl -s "$BASE_URL/disbursements?page=1&limit=5&sort_by=amount&sort_order=desc" \
  -H "Authorization: Bearer $OP_TOKEN")
check "meta.limit is echoed" 5 "$(echo "$LIST" | jq -r .meta.limit)"
check "sorted by amount desc" true \
  "$(echo "$LIST" | jq -r '[.data[].amount] | . == (. | sort | reverse)')"
check "limit above the maximum" 422 \
  "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/disbursements?limit=500" \
    -H "Authorization: Bearer $OP_TOKEN")"
check "search matches a partial name" true \
  "$(curl -s "$BASE_URL/disbursements?search=budi" -H "Authorization: Bearer $OP_TOKEN" \
    | jq -r '.meta.total > 0')"
check "filter by status" true \
  "$(curl -s "$BASE_URL/disbursements?status=APPROVED" -H "Authorization: Bearer $OP_TOKEN" \
    | jq -r '[.data[].status] | all(. == "APPROVED")')"

echo "== batch =="
BATCH=$(curl -s -X POST "$BASE_URL/disbursements/batch" -H "Authorization: Bearer $OP_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"recipient_name":"Batch OK","account_number":"111","bank_code":"BCA","amount":50000},{"recipient_name":"Batch Bad","account_number":"222","bank_code":"BCA","amount":100}]}')
check "partial success reports one failure" 1 "$(echo "$BATCH" | jq -r .data.summary.failed)"
check "partial success reports one success" 1 "$(echo "$BATCH" | jq -r .data.summary.succeeded)"

echo "== audit log =="
sleep 0.5
AUDIT=$(curl -s "$BASE_URL/audit-logs?entity_id=$DSB_ID" -H "Authorization: Bearer $SUPER_TOKEN")
check "audit records the creation and the status change" 2 "$(echo "$AUDIT" | jq -r .meta.total)"
check "audit keeps the previous status" PENDING \
  "$(echo "$AUDIT" | jq -r '.data[] | select(.action=="status_changed") | .before.status')"
check "audit keeps the new status" APPROVED \
  "$(echo "$AUDIT" | jq -r '.data[] | select(.action=="status_changed") | .after.status')"
check "audit filter by action" true \
  "$(curl -s "$BASE_URL/audit-logs?action=deleted" -H "Authorization: Bearer $SUPER_TOKEN" \
    | jq -r '[.data[].action] | all(. == "deleted")')"

echo
echo "passed: $PASS   failed: $FAIL"
[[ "$FAIL" -eq 0 ]]
