---
status: approved
approved_at: 2026-11-30T18:56:06+09:00
---

# 관리자 정산 전체 조회와 요약 대시보드

## 목표와 근거

로드맵 [우선 처리 순서](../../roadmap.md#우선-처리-순서-성능-항목-제외-2026-11-28-정리) 1번 "관리자 기능 후속"의 남은 하위 항목(정산 전체 조회·운영 도구·대시보드)을 마무리한다. 2026-11-30 설계 인터뷰(Q1~Q9)에서 다음을 정했다.

- 이번 계획은 정산 전체 조회와 `/admin` 요약 대시보드만 다룬다. 운영 도구(이벤트 재처리·배치 실행)는 보류 항목으로 옮기고 k8s 매니페스트 완료 후 재검토한다. 재처리 API는 [m6-msa.md](../../plans/m6-msa.md) P5에서 보안·감사 설계가 필요해 미뤘고, 배치 실행은 k8s CronJob 설계에 묶인다. 현재 관측은 Grafana·Alertmanager·runbook([ADR 0055](../../adr/0055-operational-alerting-and-async-flow-observability.md))으로 충분하다.
- 관리자 정산 조회는 settlement 앱이 제공한다(Q2). 플랫폼 할인 부담액은 노출하지 않는다(Q3, 보류 항목 "플랫폼 실수익 리포트"의 범위). 공연 제목 대신 공연·주최자 ID와 관리 화면 링크를 보인다(Q4).
- 대시보드는 현재 상태 요약이다(Q5). 판매 추이·통계는 로드맵 "판매 통계 집계 Batch" 계획에서 다룬다. 요약은 member·catalog·booking 모듈마다 API를 하나씩 두고 BFF가 합친다(Q6, 규칙 1, [ADR 0052 결정 7](../../adr/0052-admin-intervention-states.md#결정)과 같은 방식). "오늘 예매"는 Asia/Seoul 날짜의 `created_at` 기준이며 `booking.booking (created_at)` 인덱스를 추가한다(Q7). 전일 정산 합계 카드는 관리자 정산 API의 합계를 재사용한다(Q8).
- 새 ADR은 쓰지 않는다(Q9). 기존 관리자 조회 구조([ADR 0034](../../adr/0034-platform-admin-role-and-audit.md), [ADR 0052](../../adr/0052-admin-intervention-states.md))를 따른다. 조회는 감사 로그에 남기지 않는다(ADR 0052 결정 6).

끝났을 때 관찰할 결과:

- 관리자가 `/admin/settlements`에서 기간(최대 31일)과 주최자·공연 ID로 전체 정산을 조회한다. 필터 전체 기준의 기간 합계를 보고 다음 페이지로 이동한다.
- 관리자 메뉴의 첫 화면 `/admin`에서 다음 카드를 본다. 카드 하나의 조회가 실패하면 그 카드만 조회 실패로 표시한다.
  - 상태별 공연 수, 상태별 회원 수
  - 오늘 생성된 예매의 상태별 건수
  - 전일 정산 합계
  - 최근 감사 로그 5건
  - Grafana `Ticketing Overview` 링크
- 주최자와 일반 회원은 새 관리자 API에서 403을 받는다.

## 범위

- 포함: settlement 앱의 관리자 정산 API, Gateway 라우트, core의 요약 API 3개와 인덱스 마이그레이션, OpenAPI 스펙과 BFF 경계 스키마 재생성, `web/src/app/admin` 화면(대시보드·정산), API·runbook·로드맵 문서 갱신.
- 범위 밖:
  - 운영 도구(이벤트 재처리 API, 배치 실행 화면)
  - 판매 추이·인기 공연 통계
  - 플랫폼 할인 부담액·실수익
  - 정산 화면의 공연 제목 표시(core 공연 API의 `ids` 필터)
  - 정산 내보내기(CSV)
  - 관리자 역할 세분화
  - 주최자 정산 API의 동작 변경

## task

### T1. 관리자 정산 조회 API (settlement)

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약:
  - `settlement` 앱에 `GET /api/v1/admin/settlements`(`@PreAuthorize("hasRole('ADMIN')")`)를 추가한다. 기존 `SettlementController`의 클래스 수준 `ORGANIZER` 권한을 건드리지 않도록 별도 컨트롤러로 둔다.
  - 요청 파라미터:
    - `from`·`to`: 필수. 최대 31일이고 기존 `InvalidSettlementPeriodException` 규칙을 재사용한다.
    - `organizerId`·`performanceId`: 선택
    - `cursor`·`size`: `size` 기본 50, 최대 100. 범위 밖이면 400
  - 정렬은 `(settlement_date, performance_id)` 오름차순이다. 이 테이블은 복합 기본 키라서 커서를 `YYYY-MM-DD:<performanceId>` 문자열로 둔다. [API 규약](../../architecture/api-conventions.md)의 "마지막 항목 ID" 커서에서 벗어나므로 T6에서 규약 문서에 예외로 적는다. 형식이 잘못된 커서는 400이다.
  - 응답은 `{ items, nextCursor, totals }`이다.
    - `items` 행: 기존 주최자 응답 필드에 `organizerId`를 더한다.
    - `totals`: 커서·`size`와 무관하게 필터 전체 기준으로 `saleCount`·`saleAmount`·`refundCount`·`refundAmount`·`netAmount`·`feeAmount`·`payoutAmount`를 합한다. 결과가 없으면 0이다.
  - `platformDiscountAmount`는 노출하지 않는다. 주최자 API의 응답과 동작은 그대로 둔다.
  - 조회는 기존 jOOQ 어댑터(`DailySettlementJooqAdapter`)와 포트 구조를 따른다.
- 테스트 경계와 선례: HTTP 공개 경계의 통합 테스트다. 선례는 `SettlementApiIntegrationTests`, 테스트 클래스는 `AdminSettlementApiIntegrationTests`다. 확인할 것:
  - ADMIN은 200, ORGANIZER·USER는 403, 인증 없음은 401이다.
  - 여러 주최자의 행이 날짜·공연 순으로 나온다.
  - `organizerId`·`performanceId` 필터와 커서 이동에서 누락·중복이 없다.
  - `totals`가 페이지와 무관하게 필터 전체를 합한다.
  - 응답에 `platformDiscountAmount`가 없다.
  - 잘못된 기간·커서·size는 400이다.
  - `OpenApiContractTests` 스냅샷을 갱신한다.
- AC:

  ```bash
  UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :settlement:test --tests '*OpenApiContract*'
  ./scripts/agent/test/run-tests.sh :settlement:test --tests '*AdminSettlement*' --tests '*SettlementApi*' --tests '*OpenApiContract*'
  ```

### T2. Gateway 관리자 정산 라우트

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: `GatewayRoutes`의 `settlement-api` 라우트 path에 `/api/v1/admin/settlements`를 더한다. 이 경로가 `core-api`보다 먼저 매칭되어야 한다. 기본 rate limit과 `Authorization` 전달은 기존 정산 라우트와 같다. 권한은 settlement 앱이 검사한다.
- 테스트 경계와 선례: `GatewayRoutingTests`의 "정산 조회는 쿼리와 인증 헤더를 포함해 settlement 앱에 전달한다" 테스트를 선례로 삼는다. 관리자 정산 요청이 쿼리와 인증 헤더를 유지한 채 settlement 스텁에 도달하고 core 스텁에는 가지 않는지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :gateway:test --tests '*GatewayRouting*'
  ```

### T3. core 관리자 요약 API 3개와 예매 생성 시각 인덱스

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: 각 모듈의 기존 관리자 컨트롤러 구조와 `@PreAuthorize("hasRole('ADMIN')")`를 따른다. 모듈 간 호출과 스키마를 넘는 조인을 만들지 않는다(규칙 1·2). 응답은 모든 enum 값을 키로 갖고, 해당 건이 없으면 0이다.
  - member: `GET /api/v1/admin/members/summary` → `{ byStatus: { ACTIVE, SUSPENDED } }`
    - 관리자 회원 목록에 선택적 `status` 필터를 추가한다. 이메일과 함께 적용한다.
  - catalog: `GET /api/v1/admin/performances/summary` → `{ byStatus: { ACTIVE, SUSPENDED, CANCELLED } }`
  - booking: `GET /api/v1/admin/bookings/summary?date=YYYY-MM-DD` → `{ date, byStatus: { PENDING, CONFIRMED, EXPIRED, CANCELLED } }`
    - `date`는 필수다. 그날 Asia/Seoul 00:00 이상 다음날 00:00 미만에 `created_at`이 있는 예매를 현재 상태로 센다.
    - 날짜 형식이 잘못되면 400이다.
    - 경로가 `/{id}`와 겹치지 않는지 확인한다.
  - `V24__add_booking_created_at_index.sql`로 `booking.booking (created_at)` 인덱스를 추가한다. 적용된 마이그레이션은 수정하지 않는다.
  - OpenAPI 스냅샷을 갱신한다. 모듈 의존이 바뀌지 않으므로 Modulith 다이어그램은 갱신하지 않는다. 변경 후 Modulith 검증(`ModularityTests`)이 통과하는지만 확인한다.
- 테스트 경계와 선례: HTTP 공개 경계의 통합 테스트다. 선례는 `AdminMemberIntegrationTests`, `AdminPerformanceIntegrationTests`, `AdminBookingIntegrationTests`이고, 각 파일에 summary 테스트를 추가한다. 확인할 것:
  - ADMIN은 200, USER·ORGANIZER는 403이다.
  - 상태별 건수가 실제 데이터와 일치하고, 없는 상태는 0이다.
  - booking 요약은 Asia/Seoul 날짜 경계를 지킨다. 전날 23:59와 당일 00:00(KST)에 생성한 예매를 구분한다.
  - 잘못된 날짜는 400이다.
  - `OpenApiContractTests`가 통과한다.
- AC:

  ```bash
  UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :core:test --tests '*OpenApiContract*'
  ./scripts/agent/test/run-tests.sh :core:test --tests '*AdminMember*' --tests '*AdminPerformance*' --tests '*AdminBooking*' --tests '*OpenApiContract*' --tests '*Modularity*'
  ```

### T4. BFF 경계 스키마와 관리자 조회·대시보드 조합

- [ ] 완료
- Blocked by: T1, T3
- 변경 범위와 제약:
  - `pnpm --dir web run api:generate`로 생성 코드를 갱신한다([ADR 0047](../../adr/0047-openapi-codegen-for-bff-boundary.md)).
  - `web/src/server/api/admin.ts`에 관리자 정산 목록과 요약 3종의 호출 함수를 추가한다. 정산은 `web/src/server/api/settlement.ts`의 기존 호출 방식을 따른다.
  - `web/src/server/aggregate/admin-dashboard.ts`를 만든다.
    - 공연 요약, 회원 요약, 오늘 예매 요약, 전일 정산 합계(`from=to=어제`, `size=1`의 `totals`), 최근 감사 로그 5건을 병렬로 조회한다.
    - 각 섹션은 `section.ts`의 `optional`로 감싸 실패한 섹션만 `unavailable`로 둔다. 세션 만료(`SessionExpiredError`)는 기존 조합 함수처럼 전파한다.
    - 오늘·어제 날짜는 Asia/Seoul 기준으로 계산하고, 테스트할 수 있도록 기준 시각을 인자로 받는다.
- 테스트 경계와 선례: 다음을 vitest로 확인한다. 선례는 `admin-booking-detail.test.ts`와 `admin.test.ts`다.
  - 스키마 파싱: 정산 목록·`totals`와 요약 응답을 파싱하고 알 수 없는 상태 키를 거부한다.
  - 대시보드 조합:
    - 전부 성공한 경우
    - 일부 섹션만 실패한 경우
    - 세션 만료를 전파하는 경우
    - KST 자정 직전·직후에 계산한 오늘·어제 날짜
  - `api-contract.test.ts`의 생성 코드 drift 검사가 통과한다.
- AC:

  ```bash
  pnpm --dir web run api:generate && git diff --exit-code -- web/src/server/api/generated
  ./scripts/agent/test/web-check.sh
  ```

  첫 줄은 생성 결과를 커밋한 뒤 다시 실행해 diff가 없는지 확인한다.

### T5. 관리자 대시보드와 정산 화면

- [ ] 완료
- Blocked by: T4
- 변경 범위와 제약:
  - 관리자 메뉴에 `개요`(`/admin`)를 맨 앞에, `정산`(`/admin/settlements`)을 `예매` 다음에 추가한다.
  - `web/src/app/admin/page.tsx`는 T4의 조합 결과를 카드로 보여 준다.
    - 실패한 카드에는 조회 실패 문구를 표시한다.
    - 공연·회원 카드의 상태는 각 목록의 상태 필터 링크로 연결한다. 회원 화면은 상태 검색과 페이지 이동을 지원한다.
    - Grafana 링크는 서버 환경 변수로 받고, 값이 없으면 링크를 숨긴다. 비밀 값이 아니므로 `web/.env.example`에 예시를 추가한다.
  - `web/src/app/admin/settlements/page.tsx`의 구성은 다음과 같다.
    - 기간·주최자 ID·공연 ID 필터, 기간 기본값은 최근 7일
    - 합계 영역과 일별 행 표
    - 다음 페이지 링크
    - 주최자 ID는 `/admin/performances?organizerId=…`로, 공연 ID는 `/admin/bookings?performanceId=…`로 연결한다.
    - 기간 오류(400)는 폼 오류로 표시한다.
  - 기존 관리자 목록 화면(`admin/bookings/page.tsx`, `admin-filters.ts`)의 필터·커서 패턴과 [프런트엔드 지침](../../rules/frontend.md)의 토큰·프리미티브 규칙을 따른다.
- 테스트 경계와 선례: 필터 파라미터 변환은 `admin-filters.ts`에 새 단위 테스트 `admin-filters.test.ts`를 만들어 확인한다(기간 기본값, 빈 값 제거, 잘못된 ID 제거). 화면 렌더링은 `web-check.sh --build`의 타입·빌드 검사로 확인한다. 브라우저 확인은 [프런트엔드 리뷰 지침](../../rules/frontend-review.md)의 headless 캡처를 따른다. 대상은 두 화면의 데스크톱·모바일 너비와 카드 일부 실패 상태다. Playwright E2E 시나리오는 추가하지 않는다.
- AC:

  ```bash
  ./scripts/agent/test/web-check.sh --build
  ```

### T6. 문서와 로드맵

- [ ] 완료
- Blocked by: T1, T2, T3, T5
- 변경 범위와 제약:
  - [API 규약](../../architecture/api-conventions.md):
    - Gateway 라우트 표와 settlement 설명에 `/api/v1/admin/settlements`를 더한다.
    - 관리자 API 표에 정산·요약 4개를 더한다.
    - 커서 절에 복합 키 커서 예외를 적는다.
  - [integrations.md](../../architecture/integrations.md): BFF의 관리자 대시보드 조합과 섹션별 실패 처리를 적는다.
  - [ERD](../../architecture/erd.md)에 인덱스 변경이 표기되는 형식이면 반영한다.
  - [runbook](../../runbook.md) 11절: 관리자 정산 조회(기간 제한, 합계 기준, 할인 부담 미포함)와 대시보드 카드 실패 시 확인 경로를 추가한다.
  - [로드맵](../../roadmap.md):
    - 별도 구현 항목에 이 계획을 완료 상태(`[x]`)로 추가한다.
    - 우선 처리 순서 1번과 성능 후속 표의 "관리자 기능 후속" 행을 제거한다.
    - 보류 항목에 "관리자 운영 도구(이벤트 재처리 API·배치 실행)"를 추가하고, 도입 시점은 "k8s 매니페스트 완료 후 재검토, 재처리 API는 보안·감사 설계 필요(m6-msa P5)"로 적는다.
- 테스트 경계와 선례: 문서 링크·표기 검사로 확인한다.
- AC:

  ```bash
  ./scripts/agent/docs/check-docs.sh docs/architecture/api-conventions.md docs/architecture/integrations.md docs/runbook.md docs/roadmap.md docs/workflow/plans/2026-11-30-admin-settlement-dashboard.md
  ```

## 최종 검증

시작 SHA부터 HEAD까지의 변경에 대해 실행한다.

```bash
./scripts/agent/test/verify-changed.sh
./scripts/agent/test/run-tests.sh
./scripts/agent/test/web-check.sh --build
```

전체 E2E(Batch E2E 기준선 포함)는 PR의 CI에서 확인한다. 로컬 E2E는 실행하지 않는다.
