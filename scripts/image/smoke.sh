#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [[ ! -f .env ]]; then
  echo '.env.example을 복사해 .env를 준비하고 비밀 값을 설정하세요.' >&2
  exit 1
fi

# 개발 스택과 브리지, 데이터 볼륨을 공유하지 않는다.
export TICKETING_IMAGE_BRIDGE_NAME="br-tkt-$BASHPID"
compose=(docker compose -p "ticketing-image-smoke-$BASHPID-$RANDOM" -f compose.yaml -f compose.apps.yaml)

cleanup() {
  local result=$?
  trap - EXIT
  if ((result != 0)); then
    "${compose[@]}" ps -a >&2 || true
    "${compose[@]}" logs --tail 120 >&2 || true
  fi
  if ! "${compose[@]}" down --volumes; then
    ((result != 0)) || result=1
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"${compose[@]}" up -d --wait --wait-timeout 180
gateway_address=$("${compose[@]}" port gateway 18000)
http_status=$(curl -fsS --max-time 15 -o /dev/null -w '%{http_code}' "http://$gateway_address/api/v1/performances")
if [[ "$http_status" != 200 ]]; then
  echo "Gateway 공개 공연 조회 실패 (HTTP $http_status)" >&2
  exit 1
fi
echo 'Gateway 공개 공연 조회 HTTP 200'

run_batch() {
  local service=$1 job=$2 db_variable=$3 user_variable=$4
  shift 4
  "${compose[@]}" run --rm --no-deps -T "$service" "--spring.batch.job.name=$job" "$@"

  local state
  state=$("${compose[@]}" exec -T postgres sh -eu -c '
    exec psql -X -qtA -v ON_ERROR_STOP=1 -v job_name="$3" -d "$(printenv "$1")" -U "$(printenv "$2")"
  ' sh "$db_variable" "$user_variable" "$job" <<'SQL'
SELECT execution.status || '|' || execution.exit_code
FROM batch.batch_job_execution execution
JOIN batch.batch_job_instance instance USING (job_instance_id)
WHERE instance.job_name = :'job_name'
ORDER BY execution.job_execution_id DESC
LIMIT 1;
SQL
  )
  if [[ "$state" != 'COMPLETED|COMPLETED' ]]; then
    echo "$service 실행 상태 확인 실패 (${state:-기록 없음})" >&2
    return 1
  fi
  echo "$service COMPLETED"
}

today=$(TZ=Asia/Seoul date +%F)
run_batch core-batch expirePendingBookingsJob POSTGRES_DB POSTGRES_USER
run_batch payment-batch paymentReconciliationJob TICKETING_PAYMENT_POSTGRES_DB TICKETING_PAYMENT_POSTGRES_USER "targetDate=$today"
run_batch settlement-batch dailySettlementJob TICKETING_SETTLEMENT_POSTGRES_DB TICKETING_SETTLEMENT_POSTGRES_USER "targetDate=$today"
