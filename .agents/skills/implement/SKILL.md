---
name: implement
description: 승인된 실행 계획을 task마다 구현·검증·로컬 커밋한다. Claude Code의 /implement와 Codex의 $implement에서 쓴다.
disable-model-invocation: true
---

1. [실행 계획 지침](../../../docs/workflow/plans/README.md)을 읽고 지정된 계획의 승인 상태, 브랜치, 작업 트리를 확인한다. `main`에서는 시작하지 않고 사용자와 계획 브랜치를 정한다. 계획과 실제 코드가 어긋나면 사용자와 범위를 다시 확인한다.
2. 새 실행에는 현재 HEAD의 SHA를 구해 저장소 루트에서 Bash로 `./harness/bin/pipeline.py start --plan <계획 경로> --base <SHA>`를 실행한다. 같은 계획을 이어 가면 `resume`을 쓴다. `status`로 현재 계획·task, 리뷰 기준 SHA와 세션 바인딩을 확인한다.
3. 선행 task가 끝난 첫 미완료 task를 고르고, `./harness/bin/pipeline.py task <id> --ac '<명령>'`으로 등록한다. 여러 명령은 `--ac`를 반복한다. 아직 커밋하지 않은 동일 task를 재개할 때는 등록 상태와 차단 횟수를 이어 쓴다. 합의된 테스트 경계에서 [tdd](../tdd/SKILL.md)로 구현한다.
4. 계획의 task 체크박스를 갱신하고 작업 트리에 task 범위 밖 변경이 남지 않게 한다. 직접 만들지 않은 변경이면 사용자와 확인한다. `./harness/bin/pipeline.py verify --config scripts/agent/gate-rules.toml`로 커밋 전에 검증한다. 실패를 고친 뒤 다시 검증한다. 차단 상한 또는 해결하기 어려운 검사 실패는 상태와 로그를 사용자에게 보고한다.
   - 검증 성공 후 계획의 체크박스 변경과 task 범위를 스테이지한다. 커밋 직전에 `verify`를 다시 실행해 통과를 확인하고 저장소 지침에 따라 로컬 커밋한다. 작업 트리가 그대로면 재검증은 검사 없이 통과한다.
   - pre-commit 훅이 실패해 파일을 고쳤으면 `verify`부터 다시 한다.
   - 커밋 뒤 `git status --porcelain`이 비어 있지 않으면 검증한 트리와 커밋이 다르므로 사용자에게 보고한다.
5. 모든 task가 끝나면 `status`의 `base_commit`으로 `./scripts/agent/test/verify-changed.sh <base_commit>..HEAD`를 실행하고 계획의 나머지 최종 검사를 실행한다. 계획에 기준 없는 `verify-changed.sh`가 적혀 있어도 이 기준으로 실행한다. 로컬 E2E는 [저장소 테스트 지침](../../../AGENTS.md#6-테스트와-검사)의 실행 조건을 따른다. 최종 검사까지만 하고 계획 상태 변경, PR, 파이프라인 종료는 [finish-plan](../finish-plan/SKILL.md)으로 넘긴다.
