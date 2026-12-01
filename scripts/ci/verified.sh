#!/usr/bin/env bash
# 같은 입력 해시로 성공한 CI 잡 기록(artifact)이 있으면 true, 없거나 확인할 수 없으면 false를 출력한다.
# 사용법: scripts/ci/verified.sh <잡> <해시>
# 필요한 환경 변수: GITHUB_REPOSITORY, GITHUB_REPOSITORY_ID, GH_TOKEN(actions: read)
# 포크에서 올린 기록은 믿지 않는다. 이 저장소의 브랜치에서 실행된 기록만 인정한다.
set -euo pipefail

job=${1:-}
hash=${2:-}
if [[ ! $job =~ ^[a-z][a-z0-9-]*$ || ! $hash =~ ^[0-9a-f]{40}$ ]]; then
  echo "사용법: $0 <잡> <해시 40자>" >&2
  exit 2
fi
if [[ ! ${GITHUB_REPOSITORY:-} =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ || ! ${GITHUB_REPOSITORY_ID:-} =~ ^[0-9]+$ ]]; then
  echo 'GITHUB_REPOSITORY와 GITHUB_REPOSITORY_ID가 필요합니다.' >&2
  exit 2
fi

name="ci-pass-$job-$hash"
if ! response=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$name&per_page=100" 2>/dev/null); then
  echo "검증 기록 조회 실패: $name. 잡을 실행합니다." >&2
  echo false
  exit 0
fi
if ! jq -e --arg name "$name" --argjson repo "$GITHUB_REPOSITORY_ID" '
  any(.artifacts[]?; .name == $name and .expired == false
    and .workflow_run.repository_id == $repo and .workflow_run.head_repository_id == $repo)
' <<< "$response" > /dev/null 2>&1; then
  echo false
  exit 0
fi
echo true
