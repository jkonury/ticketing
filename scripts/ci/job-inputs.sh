#!/usr/bin/env bash
# CI 잡의 입력 해시를 출력한다. 같은 해시로 성공한 기록이 있으면 ci.yml이 잡을 생략한다.
# 사용법: scripts/ci/job-inputs.sh <잡>
# 입력은 추적 파일 전체에서 그 잡과 확실히 무관한 경로만 뺀다. 놓칠 바에는 더 돌린다.
# .github와 scripts/ci는 항상 입력에 포함한다. Exit code: 0 정상, 2 사용법 오류.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

job=${1:-}
# 모든 잡에서 빼는 경로. 에이전트 도구와 문서는 CI 잡이 읽지 않는다(docs 잡 제외).
agent_tools=('.agents/**' '.claude/**' '.codex/**' 'harness/**')
# 문서는 빼되 OpenAPI 명세는 백엔드·web 입력이다.
docs=('docs/**' '**/*.md')
backend_modules=('common/**' 'contract/**' 'core*/**' 'payment*/**' 'settlement*/**' 'realtime/**' 'gateway/**'
  'fake-pg/**' 'e2e/**' 'loadtest/**' 'build-logic/**' 'gradle/**' 'config/**' 'docker/**' 'deploy/**')

case "$job" in
  backend | images | backend-e2e) excludes=("${agent_tools[@]}" "${docs[@]}" 'web/**') ;;
  web) excludes=("${agent_tools[@]}" "${docs[@]}" "${backend_modules[@]}" 'observability/**') ;;
  web-e2e | ui-capture) excludes=("${agent_tools[@]}" "${docs[@]}" 'observability/**') ;;
  # 알림 규칙 검사가 docs/runbook.md의 절 제목을 확인한다.
  observability) excludes=("${agent_tools[@]}" 'web/**') ;;
  docs) excludes=() ;;
  *) echo "사용법: $0 <backend|images|backend-e2e|web|web-e2e|ui-capture|observability|docs>" >&2; exit 2 ;;
esac

pathspecs=(.)
for pattern in "${excludes[@]}"; do pathspecs+=(":(exclude,glob)$pattern"); done

{
  printf 'job %s\n' "$job"
  {
    git ls-files -s -- "${pathspecs[@]}"
    git ls-files -s -- ':(glob).github/**' ':(glob)scripts/ci/**' ':(glob)docs/api/openapi/**'
  } | LC_ALL=C sort -u
} | sha256sum | cut -c1-40
