#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

for script in scripts/image/*.sh; do
  bash -n "$script"
done

compose=(docker compose -f compose.yaml -f compose.apps.yaml)
if [[ ! -f .env ]]; then
  compose+=(--env-file .env.example)
fi
"${compose[@]}" --profile batch config -q

# Buildx의 정적 검사도 BuildKit에 연결해야 한다.
if ! docker info >/dev/null 2>&1; then
  echo 'Shell·Compose 검사 통과. Docker에 연결할 수 없어 Dockerfile 검사는 생략한다.' >&2
  exit 0
fi

docker buildx build --check -f docker/jvm.Dockerfile --build-arg MODULE=core .
docker buildx build --check -f docker/web.Dockerfile .
