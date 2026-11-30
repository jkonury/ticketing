---
status: approved
approved_at: 2026-11-29T23:47:24+09:00
---

# 회차별 대기열 적용 기간

## 목표와 근거

모든 예매 생성에 대기열과 입장 토큰을 요구하지 않는다. 플랫폼 관리자가 회차마다 지정한 **대기열 적용 기간**에만 요구한다. 결정은 [ADR 0058](../../adr/0058-schedule-queue-window.md)을 따르고, 기존 계약은 [ADR 0020](../../adr/0020-gateway-verification-contracts.md)과 [ADR 0021](../../adr/0021-realtime-queue-and-sse-contracts.md)에 있다. 이 작업은 M6 잔여 작업과 무관하다. [로드맵의 별도 구현 항목](../../roadmap.md#별도-구현-항목)

끝났을 때 관찰할 결과:

- 정책이 없는 회차의 예매 페이지는 대기열 화면 없이 바로 좌석 선택을 보여 준다. 이때 토큰 없는 예매 생성이 성공한다.
- 관리자가 `/admin/performances/[id]/schedules`에서 회차에 기간을 지정하면 다음과 같이 동작한다.
  - 기간 안의 예매 페이지는 대기열을 거친다.
  - 기간 안에서 토큰 없이 예매를 생성하면 403 `ADMISSION_TOKEN_REQUIRED`로 응답한다.
- 기간이 끝나도 남은 대기자는 순서대로 입장한다. 종료 뒤의 신규 진입자는 대기 없이 좌석 선택으로 간다.
- 기존 E2E, Playwright, Gatling 시뮬레이션은 seed에서 기간을 설정하고 지금과 같은 대기열 경로로 돈다.

이 계획에서 확정하는 이름은 다음과 같다. ADR 0058은 이름을 정하지 않았다.

| 대상 | 이름 |
| --- | --- |
| Redis 키 | `queue:window:{<scheduleId>}` Hash. 필드 `startsAt`, `endsAt`(epoch ms), TTL은 `endsAt` + 1일 |
| 역할 헤더 | `X-Member-Role`(JWT `role` 클레임 값) |
| 미적용 응답 상태 | `QueueResponseStatus.NOT_REQUIRED` |
| 정책 조회 실패 오류 | 503 `QUEUE_POLICY_UNAVAILABLE` |
| 관리 API 응답 | `{ startsAt, endsAt }`. 정책이 없으면 `GET`은 404 `QUEUE_WINDOW_NOT_FOUND`, `DELETE`는 204(멱등) |

## 범위

- 포함:
  - Gateway: 역할 헤더 전달, 관리 라우트, 예매 생성 판정
  - realtime: 관리 API, 미적용 응답
  - realtime OpenAPI 스펙과 web 생성 스키마 재생성
  - web: 예매 흐름, 관리자 회차·대기열 페이지
  - E2E·Playwright·Gatling 시나리오와 `scripts/loadtest/seed.sh`
  - 아키텍처·API 문서
- 범위 밖:
  - core 변경
  - 임계치 기반 자동 적용
  - 주최자 설정
  - core 감사 로그 기록
  - k6 시나리오 검증과 새 k6 시나리오(seed 공유로 기간만 설정됨)
  - 판매 중지된 공연의 관리자 회차 화면(공개 공연 조회를 재사용하므로 보이지 않음)
  - Gateway 예열 트래픽에 토큰 없는 예매 생성 경로 추가

## task

### T1. Gateway 역할 헤더 전달과 관리 라우트

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약:
  - `JwtAuthenticationFilter`가 검증된 JWT의 `role`을 exchange 속성으로 저장한다. 클라이언트가 보낸 `X-Member-Role`은 `X-Member-Id`와 함께 모든 경로에서 지운다.
  - realtime으로 가는 라우트(`realtime-queues`와 새 `realtime-admin-queues`)에서만 `X-Member-Role`을 설정한다.
  - `realtime-admin-queues`는 `/api/v1/admin/queues/**`를 realtime으로 보낸다. `requireMember`와 `default` rate limit을 걸고, 순서는 `core-api`보다 앞에 둔다.
  - `GatewayRoutes.kt`의 기존 라우트 순서와 SSE 경로 동작은 그대로 둔다.
- 테스트 경계와 선례:
  - Gateway 통합 테스트로 확인하고, 선례는 `GatewayRoutingTests`다.
  - realtime 경로가 역할 헤더를 받는지 확인한다.
  - 위조한 `X-Member-Role`이 지워지고, core 경로로는 역할 헤더가 전달되지 않는지 확인한다.
  - `/api/v1/admin/queues/**`가 realtime으로 가는지, 비로그인 요청이 401인지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :gateway:test --tests '*GatewayRouting*'
  ```

### T2. realtime 대기열 적용 기간 관리 API

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약:
  - realtime의 `queue` 패키지에 `QueueKeys.window`와 기간 저장소·서비스를 추가한다.
  - 관리 컨트롤러는 `GET`·`PUT`·`DELETE /api/v1/admin/queues/{scheduleId}/window`를 제공한다.
  - 응답 코드 규칙:

    | 조건 | 응답 |
    | --- | --- |
    | `X-Member-Role`이 `ADMIN`이 아님 | 403 `FORBIDDEN` |
    | 회원 헤더 없음 | 401 |
    | `startsAt >= endsAt` | 400 `INVALID_REQUEST_BODY`(기존 realtime 오류 형식을 따름) |
    | 좌석 스냅샷 키 없음 | 404 `SCHEDULE_NOT_FOUND` |

  - `PUT`은 HSET과 PEXPIRE를 원자적으로 기록한다(단일 키 Lua 또는 트랜잭션).
  - 변경은 구조화 로그(관리자 ID, 회차, 기간)와 `queue.window.change` 카운터(`action` 태그)로 남긴다.
  - `UPDATE_OPENAPI=1`로 `docs/api/openapi/realtime.json`을 갱신한다.
- 테스트 경계와 선례:
  - realtime HTTP 통합 테스트(Testcontainers Redis)로 확인한다. 선례는 `QueueApiTests`와 `RealtimeIntegrationTestSupport`다.
  - 설정 → 조회 → 수정 → 삭제를 확인한다.
  - 역할별 403, 잘못된 기간 400, 없는 회차 404, 키 TTL을 확인한다.
  - 실행 중인 기간도 수정할 수 있는지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :realtime:test --tests '*QueueWindow*' --tests '*OpenApiContract*'
  ./gradlew :realtime:verifyNoDatabaseDependencies
  ```

### T3. 기간 밖 대기열 등록의 미적용 응답

- [x] 완료
- Blocked by: T2
- 변경 범위와 제약:
  - `QueueService.enter`가 기간을 먼저 읽는다.
  - 기간 안이면 지금과 같이 등록한다.
  - 기간 밖이거나 정책이 없으면 다음과 같이 처리한다.
    - 이미 대기·입장 중인 회원이면 기존 상태를 돌려준다.
    - 그 밖의 회원은 등록하지 않고 `NOT_REQUIRED`로 응답한다.
  - `status`, `leave`, 입장 스케줄러(`AdmissionService`)와 Lua 스크립트는 바꾸지 않는다. 기간이 끝나도 남은 대기자의 입장은 계속된다.
  - `QueueResponseStatus`에 값을 추가하고 OpenAPI 스펙을 다시 갱신한다.
- 테스트 경계와 선례:
  - realtime 통합 테스트로 확인한다. 선례는 `QueueApiTests`와 `AdmissionServiceTests`다.
  - 다음 경우를 확인한다.
    - 정책이 없으면 `NOT_REQUIRED`를 응답하고 대기열 키를 만들지 않는다.
    - 기간 안이면 `WAITING`을 응답한다.
    - 시작 전과 종료 후에는 `NOT_REQUIRED`를 응답한다.
    - 기간 중에 등록한 대기자는 기간이 끝난 뒤에도 재진입할 때 기존 순번을 유지하고, 스케줄러가 입장시킨다.
  - 시각은 테스트 `Clock`으로 조절한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :realtime:test --tests '*QueueApi*' --tests '*AdmissionService*' --tests '*OpenApiContract*'
  ```

### T4. Gateway 예매 생성의 기간 판정

- [x] 완료
- Blocked by: T2
- 변경 범위와 제약:
  - `AdmissionTokenFilter`의 토큰 경로는 바꾸지 않는다.
  - 토큰이 없으면 기존 본문 상한 처리(`validateBody`의 본문 읽기와 `admissionSchedule`)로 회차를 얻는다. 그다음 `queue:window:{<scheduleId>}`를 HMGET으로 읽는다.
    - 요청 시각(주입한 `Clock`)이 `[startsAt, endsAt)` 안이면 403 `ADMISSION_TOKEN_REQUIRED`로 응답한다.
    - 기간 밖이거나 정책이 없으면 캐시한 본문으로 core에 전달한다.
    - Redis 오류는 503 `QUEUE_POLICY_UNAVAILABLE`로 응답한다.
  - 토큰 경로의 Redis 오류도 같은 503으로 맞춘다. 기존 동작이 다르면 테스트로 먼저 고정한 뒤에 바꾼다.
  - `admission-window` 단계로 `timedStage`를 기록한다.
- 테스트 경계와 선례:
  - Gateway 통합 테스트로 확인한다. 선례는 `AdmissionTokenFilterTests`다.
  - 다음 경우를 확인한다.
    - 정책이 없으면 토큰 없이 통과하고 본문이 core에 그대로 전달된다.
    - 기간 안에 토큰이 없으면 403을 응답한다.
    - 경계 시각(`startsAt`은 포함, `endsAt`은 제외)을 지킨다.
    - 토큰이 있는 요청은 기간과 관계없이 기존 판정을 따른다.
    - 잘못된 본문은 400, Redis 중단은 503을 응답한다.
  - `RateLimitTests`의 순서 보장(한도가 먼저 적용됨)이 그대로인지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :gateway:test --tests '*AdmissionTokenFilter*' --tests '*RateLimit*'
  ```

### T5. 기존 대기열 시나리오의 기간 설정과 E2E 추가

- [x] 완료
- Blocked by: T1, T3, T4
- 변경 범위와 제약:
  - E2E 클라이언트:
    - `E2eClient`에 관리자 기간 설정 함수를 추가한다.
    - 대기열을 거치는 기존 E2E(`BookingFlowE2eTests`, `AdmissionGuardE2eTests`, `MultiInstanceE2eTests`, `SagaRecoveryE2eTests` 등 대기열을 호출하는 곳)는 회차를 만든 뒤 기간을 설정한다.
    - 새 E2E로 다음을 확인한다.
      - 정책이 없으면 토큰 없이 예매가 확정된다.
      - 기간 안에서 토큰이 없으면 403을 받는다.
      - 기간 밖의 대기열 등록은 `NOT_REQUIRED`를 응답한다.
  - `scripts/loadtest/seed.sh schedule`: 로컬로 서명한 ADMIN JWT로 Gateway를 거쳐 기간을 설정한다. 기간은 현재부터 회차 시작까지다. Gatling 시뮬레이션은 이 seed를 공유하므로 코드를 바꾸지 않는 것이 목표다. 바꿔야 하면 `loadtest/gatling`의 해당 부분만 고친다.
  - web Playwright: `web/e2e/support/seed.ts`가 관리자 로그인으로 기간을 설정한다. 이 작업은 T7의 BFF 경로가 생긴 뒤에 하므로 T7로 미룬다.
  - Gateway 예열 트래픽은 토큰을 보내므로 바꾸지 않는다.
- 테스트 경계와 선례:
  - 로컬에서는 컴파일과 스크립트 문법만 확인한다. 전체 E2E는 PR CI에서 확인한다.
  - seed는 로컬 스택에서 `seed.sh schedule --scenario hot-seats` 한 번으로 기간 키가 생기는지 확인한다(스택이 떠 있을 때).
- AC:

  ```bash
  ./gradlew :e2e:testClasses :loadtest-gatling:classes
  bash -n scripts/loadtest/seed.sh
  ```

### T6. web 예매 흐름의 대기열 생략

- [x] 완료
- Blocked by: T3
- 변경 범위와 제약:
  - `pnpm --dir web run api:generate`로 realtime 스키마를 다시 생성한다.
  - `Queue` 컴포넌트는 등록 응답이 `NOT_REQUIRED`이면 입장 토큰 없이 좌석 단계로 넘긴다.
  - `BookingFlow`·`Seats`의 `admission`은 선택값이 된다.
  - `/api/bookings` 라우트와 `server/api/booking.ts`는 다음과 같이 바뀐다.
    - `admissionToken`을 선택값으로 받는다.
    - 값이 있을 때만 `X-Admission-Token`을 보낸다.
  - 403 `ADMISSION_TOKEN_REQUIRED`·`ADMISSION_TOKEN_INVALID`를 받으면 대기열로 돌아가는 기존 처리를 유지한다(기간 시작 직후 경우). 503 `QUEUE_POLICY_UNAVAILABLE`의 사용자 메시지를 `error-messages.ts`에 추가한다.
  - [프런트엔드 지침](../../rules/frontend.md)을 따른다.
- 테스트 경계와 선례:
  - 컴포넌트·라우트 단위 테스트로 확인한다. 선례는 `booking-flow.test.tsx`와 `routes.test.ts`다.
  - 다음을 확인한다.
    - `NOT_REQUIRED` 응답에서 대기열 화면 없이 좌석 화면이 보인다.
    - 토큰 없이 예매를 생성할 때 헤더를 보내지 않는다.
    - 토큰이 필요하다는 403을 받으면 대기열로 돌아간다.
- AC:

  ```bash
  pnpm --dir web run api:generate && git diff --exit-code -- web/src/server/api/generated
  pnpm --dir web run typecheck
  pnpm --dir web run lint
  pnpm --dir web test
  ```

  첫 줄은 커밋 후 재생성 결과가 커밋된 파일과 같은지 확인하는 용도다.

### T7. 관리자 회차·대기열 페이지와 Playwright seed

- [x] 완료
- Blocked by: T1, T2, T6
- 변경 범위와 제약:
  - `server/api/admin.ts`에 기간 조회·설정·삭제 함수를 추가한다(realtime 생성 스키마 사용).
  - 새 페이지 `/admin/performances/[id]/schedules`를 추가한다.
    - 공개 공연 상세 조회(`server/api/catalog.ts`)의 회차 목록과 회차별 기간 조회를 BFF에서 조합한다.
    - 회차마다 기간 표시와 설정·해제 폼(서버 액션)을 둔다. 입력과 표시는 서울 시각(`lib/datetime`)으로 한다.
  - 공연 목록 행에 링크를 추가한다(`CANCELLED` 제외).
  - 기존 `features/admin`의 폼과 액션 구조(`suspension-form`, `suspension-actions`)를 따른다.
  - `web/e2e/support/seed.ts`의 대기열 회차 seed에서 기간을 설정한다. 정책 없는 회차의 예매 흐름 Playwright 시나리오를 하나 추가한다.
- 테스트 경계와 선례:
  - 서버 액션과 API 단위 테스트로 확인한다. 선례는 `suspension-actions.test.ts`와 `admin.test.ts`다.
  - 입력 검증(시작 < 종료), 오류 코드 메시지, 성공 후 재검증을 확인한다.
  - Playwright는 PR CI에서 확인한다.
- AC:

  ```bash
  pnpm --dir web run typecheck
  pnpm --dir web run lint
  pnpm --dir web test
  ```

### T8. 문서 갱신

- [x] 완료
- Blocked by: T1, T2, T3, T4, T5, T6, T7
- 변경 범위와 제약:
  - `docs/architecture/flows.md` 6.1:
    - "구현 예정" 표기를 지운다.
    - Gateway 규칙의 입장 토큰 적용 범위·라우트 목록·503을 고친다.
    - realtime 규칙에 관리 API와 `NOT_REQUIRED`를 넣는다.
  - `docs/architecture/redis.md`: 키 이름을 확정한다.
  - `docs/architecture/api-conventions.md`: 라우트 표와 API 목록, 오류 코드를 고친다.
  - 런북의 로컬 대기열 확인 절차가 있으면 기간 설정 방법을 넣는다.
  - `docs/roadmap.md`의 항목을 체크한다.
- 테스트 경계와 선례: 문서 검사.
- AC:

  ```bash
  ./scripts/agent/docs/check-docs.sh docs/architecture docs/roadmap.md docs/runbook.md
  ```

## 최종 검증

- 시작 SHA부터 HEAD까지: `./scripts/agent/test/verify-changed.sh`
- JVM 변경 최종: `./scripts/agent/test/run-tests.sh` (필터 없음)
- PR CI: 백엔드 E2E 전체와 web Playwright(`./scripts/e2e/run.sh --web` 상당)를 확인한다. 로컬 E2E는 실행하지 않는다.
- 부하 측정은 이 계획에 넣지 않는다. 대기열 경로의 성능 비교가 필요하면 별도 요청으로 Gatling `QueueSurgeSimulation`을 측정한다.
