#!/usr/bin/env bash
set -euo pipefail
umask 077
prefix="apollo-autoqa-$(openssl rand -hex 5)"
db="$prefix-db"
app="$prefix-app"
network=$(docker network create "$prefix")
cleanup() {
  docker rm -fv "$app" "$db" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT
docker run -d --name "$db" --network "$network" mongo:7.0.16 --replSet qa --bind_ip_all >/dev/null
mongo() { docker exec "$db" mongosh --quiet --eval "$1"; }
for n in {1..25}; do if mongo 'db.adminCommand({ping:1})' >/dev/null 2>&1; then break; fi; sleep 1; done
mongo "rs.initiate({_id:'qa',members:[{_id:0,host:'$db:27017'}]})"
for n in {1..25}; do if mongo 'quit(db.hello().isWritablePrimary?0:1)'; then break; fi; sleep 1; done
args=(--network "$network" -e "MONGO_URL=mongodb://$db:27017/?replicaSet=qa" -e "DB_NAME=apollo_p40_browser_qa_${prefix##*-}")
image=apollo-p64384:96b41ee8acfc375abadafba946e6bb1e3b60b71a
docker run --rm "${args[@]}" --entrypoint python "$image" p40_seed_ci.py >/dev/null
# O executor acessa a porta publicada apenas em loopback.
export APOLLO_MFA_KEY=$(openssl rand -base64 32 | tr '+/' '-_')
export JWT_SECRET=$(openssl rand -hex 32)
docker run -d -v "$PWD/frontend/dist:/app/web:ro" --name "$app" "${args[@]}" -e COOKIE_SECURE=false -e APOLLO_MFA_KEY -e JWT_SECRET -p 127.0.0.1::10000 "$image" >/dev/null
unset JWT_SECRET APOLLO_MFA_KEY
docker cp backend/tests "$app:/app/backend/tests"
export APOLLO_QA_FIXTURE_CONTAINER="$app"
export APOLLO_QA_OUTPUT=$(mktemp -d)
binding=$(docker port "$app" 10000/tcp)
[[ "$binding" =~ ^127\.0\.0\.1:[0-9]+$ ]]
export APOLLO_QA_ENDPOINT="http://$binding"
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 "$APOLLO_QA_ENDPOINT/api/health/ready" | jq -e '.status=="ready"'
curl -fsS "$APOLLO_QA_ENDPOINT/build-integrity.json" | jq -e --arg sha "$GITHUB_SHA" '.commit==$sha'
rc=0
if [[ $APOLLO_QA_BROWSER == chromium ]]; then
docker exec "$app" python -m pytest -q -n 0 --tb=short tests/test_{p44_reprint_authorization,p45_cash_isolation,p45_session_policy,stock_alerts,cash_register_gate,table_item_submission,sales_trends,employee_performance,employee_time_clock,sales_stock_forecast,executive_snapshot,audit_alerts,commercial_platform_authorization,public_qr_security,tenant_scope,static_file_boundary}.py || rc=1
fi
node tests/node_modules/@playwright/test/cli.js test --config tests/p64385.config.ts || rc=1
docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}}' "$db" "$app"
docker inspect -f 'reinicios={{.RestartCount}}' "$db" "$app"
exit "$rc"
