#!/usr/bin/env bash
# job-inputs.sh와 verified.sh를 임시 git 저장소와 가짜 gh로 검증한다. 네트워크와 실제 저장소 상태를 쓰지 않는다.
# 사용법: bash scripts/ci/test-job-inputs.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
failures=0

check() {
  local label=$1 expected=$2 actual=$3
  if [[ $expected == "$actual" ]]; then
    printf 'ok   %s\n' "$label"
  else
    printf 'FAIL %s: 기대 %s, 실제 %s\n' "$label" "$expected" "$actual"
    failures=$((failures + 1))
  fi
}

# 1. 입력 해시
REPO="$WORK/repo"
mkdir -p "$REPO/scripts/ci" "$REPO/.github/workflows" "$REPO/web/src" "$REPO/core/src" "$REPO/docs/api/openapi" \
  "$REPO/harness" "$REPO/observability"
cp "$ROOT/scripts/ci/job-inputs.sh" "$REPO/scripts/ci/"
for file in .github/workflows/ci.yml scripts/ci/helper.sh web/src/a.ts core/src/A.kt docs/guide.md docs/api/openapi/core.json \
  harness/tool.py observability/rules.yml README.md; do
  printf 'v1\n' > "$REPO/$file"
done
git -C "$REPO" init -q
git -C "$REPO" add -A

hash_of() { "$REPO/scripts/ci/job-inputs.sh" "$1"; }
# 파일 내용을 바꿔 스테이지하고 잡의 해시가 바뀌었는지 changed/same으로 출력한다.
change() {
  local job=$1 file=$2 before after
  before=$(hash_of "$job")
  printf 'v%s\n' "$RANDOM$RANDOM" >> "$REPO/$file"
  git -C "$REPO" add -A
  after=$(hash_of "$job")
  [[ $before == "$after" ]] && echo same || echo changed
}

check '해시는 40자 16진수' 1 "$(hash_of backend | grep -cE '^[0-9a-f]{40}$')"
check '같은 입력이면 같은 해시' "$(hash_of backend)" "$(hash_of backend)"
check '잡 이름이 다르면 해시가 다르다' changed "$([[ $(hash_of backend) == "$(hash_of images)" ]] && echo same || echo changed)"
check 'backend: web 변경은 무관' same "$(change backend web/src/a.ts)"
check 'backend: 문서 변경은 무관' same "$(change backend docs/guide.md)"
check 'backend: 루트 Markdown 변경은 무관' same "$(change backend README.md)"
check 'backend: 에이전트 도구 변경은 무관' same "$(change backend harness/tool.py)"
check 'backend: 코드 변경은 입력' changed "$(change backend core/src/A.kt)"
check 'backend: OpenAPI 명세는 입력' changed "$(change backend docs/api/openapi/core.json)"
check 'backend: 워크플로는 입력' changed "$(change backend .github/workflows/ci.yml)"
check 'backend: scripts/ci는 입력' changed "$(change backend scripts/ci/helper.sh)"
check 'web: 백엔드 코드 변경은 무관' same "$(change web core/src/A.kt)"
check 'web: web 변경은 입력' changed "$(change web web/src/a.ts)"
check 'web-e2e: 백엔드 코드 변경은 입력' changed "$(change web-e2e core/src/A.kt)"
check 'ui-capture: 백엔드 코드 변경은 입력' changed "$(change ui-capture core/src/A.kt)"
check 'ui-capture: 문서 변경은 무관' same "$(change ui-capture docs/guide.md)"
check 'ui-capture와 web-e2e는 해시가 다르다' changed "$([[ $(hash_of ui-capture) == "$(hash_of web-e2e)" ]] && echo same || echo changed)"
check 'observability: 문서 변경은 입력' changed "$(change observability docs/guide.md)"
check 'docs: 모든 변경이 입력' changed "$(change docs harness/tool.py)"
check '알 수 없는 잡은 종료 코드 2' 2 "$("$REPO/scripts/ci/job-inputs.sh" unknown 2>/dev/null; echo $?)"

# 2. 검증 기록 조회
BIN="$WORK/bin"
mkdir -p "$BIN"
# 가짜 gh는 FAKE_GH_RESPONSE 파일 내용을 출력한다. 파일이 없으면 API 실패를 흉내 낸다.
cat > "$BIN/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_GH_CALLS"
[[ -f $FAKE_GH_RESPONSE ]] || { echo 'HTTP 500' >&2; exit 1; }
cat "$FAKE_GH_RESPONSE"
EOF
chmod +x "$BIN/gh"
export FAKE_GH_RESPONSE="$WORK/response.json" FAKE_GH_CALLS="$WORK/calls" GITHUB_REPOSITORY=owner/repo GITHUB_REPOSITORY_ID=42
HASH=0123456789abcdef0123456789abcdef01234567
verified() { PATH="$BIN:$PATH" "$ROOT/scripts/ci/verified.sh" backend "$HASH" 2>/dev/null; }
artifact() { # 이름 만료여부 실행저장소 head저장소
  printf '{"total_count":1,"artifacts":[{"name":"%s","expired":%s,"workflow_run":{"repository_id":%s,"head_repository_id":%s}}]}\n' "$@"
}

artifact "ci-pass-backend-$HASH" false 42 42 > "$FAKE_GH_RESPONSE"
check '기록 있음' true "$(verified)"
check '조회 이름과 저장소' "api repos/owner/repo/actions/artifacts?name=ci-pass-backend-$HASH&per_page=100" "$(tail -n 1 "$FAKE_GH_CALLS")"
printf '{"total_count":0,"artifacts":[]}\n' > "$FAKE_GH_RESPONSE"
check '기록 없음' false "$(verified)"
artifact "ci-pass-backend-$HASH" true 42 42 > "$FAKE_GH_RESPONSE"
check '만료된 기록' false "$(verified)"
artifact "ci-pass-backend-$HASH" false 42 7 > "$FAKE_GH_RESPONSE"
check '포크에서 실행된 기록' false "$(verified)"
artifact "ci-pass-backend-$HASH" false 7 7 > "$FAKE_GH_RESPONSE"
check '다른 저장소의 기록' false "$(verified)"
artifact "ci-pass-images-$HASH" false 42 42 > "$FAKE_GH_RESPONSE"
check '다른 이름의 기록' false "$(verified)"
printf 'not json\n' > "$FAKE_GH_RESPONSE"
check '응답 형식 오류' false "$(verified)"
rm -f "$FAKE_GH_RESPONSE"
check 'API 실패' false "$(verified)"
check '잘못된 해시는 종료 코드 2' 2 "$(PATH="$BIN:$PATH" "$ROOT/scripts/ci/verified.sh" backend nothex 2>/dev/null; echo $?)"

if ((failures)); then
  printf '%d건 실패\n' "$failures"
  exit 1
fi
echo '모든 검사 통과'
