---
status: done
approved_at: 2026-11-29T22:20:26+09:00
---

# CI 실행 시간 단축과 변경 경로별 실행

## 목표와 근거

[구현 로드맵](../../roadmap.md)의 "CI 실행 시간 단축과 변경 경로별 실행" 항목이다. ADR은 쓰지 않는다. 경로 필터와 캐시 트리거는 되돌리기 쉽다.

현황(2026-11-29, 최근 PR 5건):

- PR 하나가 끝나기까지 10~13분 걸린다. 병목은 `backend` 잡 7~11분(`:core:test` 6분, `:payment:test` 3분)과 `Web E2E` 9~13분(웹 E2E 5분, 시연 스택 1.8분, 캡처 2.3분)이다. `backend E2E`는 5~7분, `images`는 4분이다.
- Gradle의 `setup-gradle` 액션은 기본 브랜치에서만 캐시를 저장한다. CI가 `pull_request`에서만 실행되어 캐시가 2026-11-18 이후 갱신되지 않았다. 그래서 web만 바꾼 PR도 백엔드 전체를 다시 컴파일하고 테스트한다.
- 경로 필터가 없다. web·docs만 바꾼 PR도 backend, backend E2E, images를 모두 실행한다.
- ruleset `protect-main`의 필수 체크는 `backend (build, ktlint, detekt)`, `web (lint, typecheck, test, format, build)`, `docs (링크, 경로 참조)`다. 워크플로 단위 `on.paths`로 거르면 필수 체크가 보고되지 않아 머지가 막힌다. 잡 단위 `if`로 skip하면 성공으로 친다.

목표:

- web·docs만 바꾼 PR은 백엔드 잡을 skip하고 5분 안에 끝난다.
- 백엔드를 바꾼 PR은 8분 이하로 끝난다. 바뀌지 않은 Gradle 모듈은 `FROM-CACHE`로 건너뛴다.

## 범위

- 포함
  - `main` push 트리거로 Gradle 캐시를 갱신한다.
  - `web-e2e.yml`을 `ci.yml`로 합친다.
  - 변경 감지 잡(`changes`)을 두고 잡 단위로 실행 조건을 건다.
  - `ci:full` 라벨로 모든 잡을 강제 실행한다.
  - 관련 문서를 갱신한다.
- 범위 밖
  - `:core:test` 분할(matrix)·JUnit 병렬·Testcontainers 공유
  - web E2E 스택과 캡처 스택 통합
  - 잡 간 Gradle 컴파일 공유

  범위 밖 항목은 T4의 재측정 결과가 목표에 못 미칠 때 따로 합의한다.
- 모듈 단위 선택 실행은 직접 구현하지 않고 Gradle 빌드 캐시에 맡긴다.

## task

### T1. main push로 Gradle 캐시 갱신

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약
  - `.github/workflows/ci.yml`에 `push: branches: [main]`을 추가한다.
  - push 이벤트에서는 `backend`와 `images`만 실행한다. 나머지 잡에는 `if: github.event_name == 'pull_request'`를 단다.
  - 동시 실행 설정을 `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`로 바꿔 main 실행이 취소되지 않게 한다.
  - `permissions`은 `contents: read`를 유지한다.
- 테스트 경계와 선례
  - 워크플로 문법은 `actionlint`로 검사한다(`go run github.com/rhysd/actionlint/cmd/actionlint@latest` 또는 Docker 이미지 `rhysd/actionlint`).
  - 동작은 머지 뒤 main의 Actions 실행과 `gh cache list`의 `gradle-build-cache` 갱신 시각으로 확인한다.
- AC
  - `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -color` 통과
  - `./scripts/agent/test/verify-changed.sh` 통과

### T2. Web E2E 잡을 ci.yml로 이전

- [x] 완료
- Blocked by: T1
- 변경 범위와 제약
  - `web-e2e.yml`의 `web-e2e` 잡을 단계 그대로 `ci.yml`로 옮기고 `web-e2e.yml`을 지운다.
  - 잡 이름 `web E2E + 화면 캡처`와 artifact 이름(`ui-capture`, `visual-baseline`, `web-e2e-logs`)을 유지한다.
  - `web-e2e.yml`을 가리키는 문서를 고친다: `docs/rules/backend-testing.md`, `web/capture/README.md`. 과거 기록(`docs/reviews/`, 완료된 계획, ADR 0053)은 고치지 않는다.
- 테스트 경계와 선례: T1과 같다. PR에서 `web E2E + 화면 캡처` 체크가 CI 워크플로 아래에 나타나는지 확인한다.
- AC
  - `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -color` 통과
  - `./scripts/agent/test/verify-changed.sh` 통과

### T3. 변경 감지 잡과 잡별 실행 조건

- [x] 완료
- Blocked by: T2
- 변경 범위와 제약
  - `changes` 잡이 SHA로 고정한 `dorny/paths-filter`로 필터별 출력을 낸다. 각 잡은 `needs: changes`와 `if`로 실행 여부를 정한다.
  - 필수 체크(backend, web, docs)는 잡 단위 `if`로만 skip한다. 워크플로 단위 `paths`는 쓰지 않는다.
  - `pull_request.types`에 `labeled`를 더한다. `ci:full` 라벨이 있거나 `.github/workflows/**`가 바뀌면 모든 잡을 실행한다.
  - push(main) 이벤트는 필터와 무관하게 T1의 잡을 실행한다.
  - 필터:

    | 잡 | 실행 조건 |
    | --- | --- |
    | backend, images | 백엔드 모듈(`common`, `contract`, `core*`, `payment*`, `settlement*`, `realtime`, `gateway`, `fake-pg`, `e2e`, `loadtest/gatling`), `build-logic/**`, `gradle/**`, 루트 Gradle 파일, `config/**`, `docker/**`, `scripts/image/**`, `compose*.yaml`, `.dockerignore`, `docs/api/openapi/**` |
    | backend E2E | 백엔드 모듈의 `src/main/**`, `e2e/**`, `scripts/e2e/**`, `compose*.yaml`, `docker/**`, 빌드 설정 |
    | web | `web/**`, `docs/api/openapi/**` |
    | web E2E | `web/**`, 백엔드 모듈의 `src/main/**`, `scripts/e2e/**`, `compose*.yaml`, `docker/**`, 빌드 설정 |
    | observability | `observability/**`, `compose.observability.yaml`, `scripts/observability/**` |
    | docs | 항상 실행 |

- 테스트 경계와 선례
  - 경로 분류의 선례는 `scripts/agent/test/verify-changed.sh`의 매핑이다. 필터는 이 매핑보다 넓게 잡는다. 놓칠 바에는 더 돌린다.
  - 동작은 이 계획의 PR(워크플로 변경이므로 전체 실행)과 web만 바꾼 후속 PR(백엔드 잡 skip)로 확인한다.
- AC
  - `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -color` 통과
  - `./scripts/agent/test/verify-changed.sh` 통과

### T4. 문서 갱신과 재측정

- [x] 완료
- Blocked by: T3
- 변경 범위와 제약
  - `docs/rules/backend-testing.md`의 "E2E·부하·CI 실행" 절에 다음을 적는다.
    - 트리거(PR, main push)
    - 경로별 실행 조건의 요약과 기준 파일(`ci.yml`의 `changes` 잡)
    - `ci:full` 라벨
  - 머지 뒤 PR 3건 이상의 잡별 시간을 이 계획의 "결과" 절에 기록하고 목표 달성 여부를 적는다. 목표에 못 미치면 범위 밖 항목의 후속 합의를 요청한다.
  - 로드맵 항목에 완료 표시를 한다.
- 테스트 경계와 선례: 문서 검사
- AC
  - `./scripts/agent/docs/check-docs.sh docs/rules/backend-testing.md docs/workflow/plans/2026-11-29-ci-speedup.md docs/roadmap.md` 통과

## 최종 검증

- 시작 SHA부터 HEAD까지 `./scripts/agent/test/verify-changed.sh <시작 SHA>..HEAD`를 실행한다. JVM 코드는 바꾸지 않으므로 `run-tests.sh`는 실행하지 않는다.
- PR의 CI에서 모든 잡이 실행되고 통과하는지 확인한다. 워크플로 파일 변경은 전체 실행 조건에 해당한다.
- 머지 뒤 확인할 것:
  - main push 실행이 캐시를 저장했는지
  - web만 바꾼 PR에서 backend, backend E2E, images가 skip되고 필수 체크가 통과하는지

## 결과

- 로컬에서 `actionlint`, 변경 범위 검사, 문서 검사와 잡 선택 시나리오 17건을 통과했다.
- PR의 전체 CI 확인이 남았다. 강제 실행을 사용하려면 저장소에 `ci:full` 라벨을 생성해야 한다.
- 머지 뒤 측정(2026-11-30~12-01, PR 4건과 main push)
  - main push가 Gradle 캐시를 저장했다. 백엔드 변경 PR에서 FROM-CACHE가 117건 적용됐다.
  - 웹만 바꾼 PR(#24)은 백엔드 잡이 생략되고 필수 체크가 통과했다. 그래도 `web E2E + 화면 캡처`가 679초 걸려 전체 697초였다. 5분 목표에 못 미쳤다.
  - 백엔드·웹 변경 PR 3건은 544~571초였다. 8분 목표는 달성했다. `backend` 391초 중 `:core:test`가 278초였다.
- 목표 미달 항목은 [2차 계획](./2026-12-01-ci-speedup-2.md)에서 후속으로 합의해 진행한다.
