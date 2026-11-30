---
status: approved
approved_at: 2026-12-01T01:21:00+09:00
---

# 판매 통계 집계 Batch

## 목표와 근거

[로드맵 우선 처리 순서](../../roadmap.md#우선-처리-순서-성능-항목-제외-2026-11-28-정리) 2번 항목이다. 도입 조건인 핵심 Batch 3종(M2)은 완료됐다. [관리자 정산 대시보드 계획](2026-11-30-admin-settlement-dashboard.md)의 Q5에서 판매 추이와 통계를 이 항목으로 넘겼다. 2026-12-01 설계 인터뷰(Q1~Q13)에서 정한 내용은 [ADR 0060](../../adr/0060-sales-stats-batch-on-settlement-copies.md)에 기록했다.

- Q1: 관리자만 `/admin/sales`에서 본다. 주최자의 회차별 화면은 이번 범위에서 뺀다.
- Q2, Q7: settlement의 판매·환불 사본에서 계산한다. 코드는 `io.github.ticketing.settlement` 패키지의 포트·어댑터 구조에 둔다.
- Q3: 판매 사본에 `seat_count`를 추가한다. 기존 행은 NULL이고, 통계에서는 매수 미상 건수로 센다.
- Q4, Q11: 집계 단위는 KST 날짜 × 회차다. 판매는 확정일, 환불은 취소일에 귀속하며 정산과 같은 날짜 규칙이다.
- Q5: 금액은 정가 기준이고 할인액은 노출하지 않는다.
- Q6: 별도 Job `dailySalesStatsJob`을 `settlement-batch`로 실행한다. 파라미터는 `targetDate`와 `run.id`다.
- Q8: 관리자 API는 일별 추이와 공연 순위 두 개다. 조회 기간은 최대 92일이다.
- Q9: 배치 결과만 보여 준다(전일까지 집계).
- Q10: core 관리자 공연 목록에 `ids` 필터를 추가해 순위에 공연 제목을 붙인다.
- Q13: Batch E2E 기준선은 바꾸지 않는다.

끝났을 때 관찰할 결과:

- `settlement-batch`로 `dailySalesStatsJob targetDate=<날짜>`를 실행하면 그날의 회차별 통계가 적재된다. 같은 날짜를 새 `run.id`로 다시 실행해도 결과가 같다.
- 관리자가 `/admin/sales`에서 다음을 본다.
  - 기간(기본 최근 30일, 전일까지)의 일별 판매 추이
  - 공연 순위(제목 포함): 순판매액 순 상위 10개
  - 공연을 고르면 그 공연의 일별 추이와 회차별 내역
- 주최자와 일반 회원은 새 관리자 API에서 403을 받는다.

## 범위

- 포함:
  - settlement:
    - 판매 사본 `seat_count` 추가
    - 통계 테이블과 `dailySalesStatsJob`
    - 관리자 통계 API 2개와 OpenAPI 스냅샷
  - Gateway 라우트
  - core 관리자 공연 목록의 `ids` 필터
  - BFF 경계 스키마 재생성, 관리자 통계 조합, `/admin/sales` 화면
  - Batch·ERD·API 규약·integrations·런북·로드맵 문서
- 범위 밖:
  - 주최자 통계 화면과 API
  - 시간대별 판매 곡선
  - 당일 실시간 통계
  - 할인액과 실수익 통계
  - 기존 판매 사본의 좌석 수 백필
  - k8s CronJob 매니페스트(M6 잔여 작업에서 다룬다)
  - Batch E2E 기준선 변경
  - 관리자 개요 화면의 통계 카드

## task

### T1. 판매 사본에 좌석 수 저장

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약:
  - `settlement/src/main/resources/db/migration/V4__add_booking_sale_seat_count.sql`로 `settlement.booking_sale.seat_count integer NULL`을 추가한다. 적용된 마이그레이션은 수정하지 않는다.
  - `RecordSaleCommand`에 `seatCount`를 추가한다. `BookingEventListener`는 `event.seatIds.size`를 넘기고, `SettlementCopyJooqAdapter`는 이 값을 저장한다.
  - 계약 이벤트는 바꾸지 않는다.
  - DB 이전 스크립트 `scripts/db/migrate-settlement-data.sh`는 열을 명시해 복사한다. 옛 스키마에는 이 열이 없으므로 스크립트는 수정하지 않는다.
- 테스트 경계와 선례: 선례는 `SettlementKafkaIntegrationTests`다(Kafka에서 사본까지의 공개 경계).
  - 확정 이벤트의 `seatIds` 크기가 `seat_count`에 저장되는지 확인한다.
  - 기존 중복·순서 역전 테스트가 그대로 통과하는지 확인한다.
  - `SettlementCutoverIntegrationTests`로 이전 경로가 깨지지 않는지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :settlement:test --tests '*SettlementKafka*' --tests '*SettlementCutover*'
  ```

### T2. 통계 테이블과 `dailySalesStatsJob`

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약:
  - `V5__create_daily_sales_stats.sql`로 `settlement.daily_sales_stats`를 만든다.
    - 열: `stats_date`, `schedule_id`, `performance_id`, `organizer_id`, `sale_count`, `seat_count`, `unknown_seat_sale_count`, `sale_amount`, `refund_count`, `refund_amount`, `net_amount`, `calculated_at`
    - PK는 `(stats_date, schedule_id)`이고, 인덱스는 `(performance_id, stats_date)`다.
  - 집계 규칙([ADR 0060](../../adr/0060-sales-stats-batch-on-settlement-copies.md) 결정 3·4)
    - 판매: 확정 시각의 KST 날짜가 대상일인 판매 사본의 건수와 정가 합
      - `seat_count`: 판매 사본 좌석 수의 합
      - `unknown_seat_sale_count`: `seat_count`가 NULL인 판매 건수
    - 환불: 취소 시각의 KST 날짜가 대상일이고 판매 사본이 있는 환불. 판매 사본의 회차와 정가를 쓴다.
    - 순판매액: 판매액 − 환불액
  - Job: `DailySalesStatsJobConfig`(`adapter.provided.batch`, `@Profile("batch")`)
    - 파라미터 검증은 `dailySettlementJob`과 같다. `targetDate`는 필수이고 식별 파라미터여야 하며 ISO 날짜여야 한다.
    - Step은 tasklet 하나다. 한 트랜잭션에서 대상 날짜의 행을 지우고 jOOQ `INSERT … SELECT`로 다시 적재한다. 하루치 회차 행 수가 작아 chunk가 필요 없다.
  - 포트와 어댑터
    - `SalesStatsCommandPort`: `replaceDailyStats(date, calculatedAt)`
    - 구현은 jOOQ 어댑터 `DailySalesStatsJooqAdapter`다.
  - `settlement/src/main/resources/application.yml`의 `ticketing.batch.metrics.jobs`에 `dailySalesStatsJob`을 추가한다. 기존 Batch 실패·성공 지표와 알림 규칙이 이 Job에도 적용된다.
- 테스트 경계와 선례: 선례는 `DailySettlementJobTests`(Job 실행 공개 경계)다. 새 테스트 클래스는 `DailySalesStatsJobTests`다. 확인할 것:
  - KST 자정 직전·직후의 확정은 서로 다른 날짜에 들어간다.
  - 판매일과 다른 날 취소된 환불은 취소일의 해당 회차에 들어간다.
  - 판매 사본이 없는 환불은 세지 않는다.
  - `seat_count`가 NULL인 판매는 매수 합에서 빠지고 `unknown_seat_sale_count`로 센다.
  - 같은 날짜에 대해 지연 사본을 추가하고 새 `run.id`로 재실행하면 결과에 반영된다. 사본 변경 없이 재실행하면 결과가 같다.
  - `targetDate`가 없거나 형식이 잘못되면 실행이 거부된다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :settlement:test --tests '*DailySalesStatsJob*' --tests '*DailySettlementJob*' --tests '*HexagonalArchitecture*'
  ```

### T3. 관리자 판매 통계 API (settlement)

- [ ] 완료
- Blocked by: T2
- 변경 범위와 제약:
  - `AdminSalesStatsController`(`@RequestMapping("/api/v1/admin/sales-stats")`, `@PreAuthorize("hasRole('ADMIN')")`)를 추가한다. 조회 포트와 jOOQ 어댑터는 기존 정산 조회 구조를 따른다.
  - 기간 검증
    - `from`·`to`는 필수다. `from ≤ to`이고 최대 92일이며, 어긋나면 400이다.
    - 정산 기간 예외(31일)와는 별도 예외 코드를 쓴다.
  - `GET /daily?from&to&performanceId?`
    - `items`: 기간의 모든 날짜를 오름차순으로 반환하고, 행이 없는 날짜는 0으로 채운다. 필드는 `date`, `saleCount`, `seatCount`, `unknownSeatSaleCount`, `saleAmount`, `refundCount`, `refundAmount`, `netAmount`다.
    - `performanceId`를 지정하면 `items`는 그 공연의 합계다.
    - `performanceId`를 지정하면 `schedules`도 반환한다. 기간 합계를 회차별로 묶고 `scheduleId` 오름차순으로 정렬하며, 필드는 `items`와 같고 `date` 대신 `scheduleId`다. 지정하지 않으면 `schedules`는 빈 배열이다.
  - `GET /performances?from&to&limit`
    - `limit`은 기본 10, 최대 50이고, 범위 밖이면 400이다.
    - 응답 `items`는 공연별 기간 합계다(`performanceId`, `organizerId`, 그 외 합계 필드는 위와 같다).
    - 정렬은 `netAmount` 내림차순, 같으면 `performanceId` 오름차순이다.
  - 응답에 할인액은 없다.
  - 공연 제목은 BFF가 붙인다(T6).
- 테스트 경계와 선례: HTTP 공개 경계의 통합 테스트다. 선례는 `AdminSettlementApiIntegrationTests`이고, 새 테스트 클래스는 `AdminSalesStatsApiIntegrationTests`다. 확인할 것:
  - ADMIN은 200, ORGANIZER·USER는 403, 인증 없음은 401이다.
  - 일별 응답은 빈 날짜를 0으로 채우고 날짜순으로 나온다.
  - `performanceId` 필터를 주면 회차별 합계가 일별 합과 일치한다.
  - 순위의 정렬과 동점 처리, `limit`을 지킨다.
  - 92일 초과, `from > to`, 잘못된 날짜, 범위 밖 `limit`은 400이다.
  - 응답에 할인액 필드가 없다.
  - `OpenApiContractTests` 스냅샷을 갱신한다.
- AC:

  ```bash
  UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :settlement:test --tests '*OpenApiContract*'
  ./scripts/agent/test/run-tests.sh :settlement:test --tests '*AdminSalesStats*' --tests '*AdminSettlement*' --tests '*OpenApiContract*'
  ```

### T4. Gateway 판매 통계 라우트

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: `GatewayRoutes`의 `settlement-api` 라우트 path에 `/api/v1/admin/sales-stats/**`를 더한다. 하위 경로가 있으므로 패턴으로 매칭하고, `core-api`보다 먼저 매칭되게 한다. rate limit과 인증 헤더 전달은 기존 정산 라우트와 같다.
- 테스트 경계와 선례: 선례는 `GatewayRoutingTests`의 관리자 정산 라우트 테스트다. `/api/v1/admin/sales-stats/daily`와 `/api/v1/admin/sales-stats/performances` 요청이 쿼리와 인증 헤더를 유지한 채 settlement 스텁에 도달하고 core 스텁에는 가지 않는지 확인한다.
- AC:

  ```bash
  ./scripts/agent/test/run-tests.sh :gateway:test --tests '*GatewayRouting*'
  ```

### T5. core 관리자 공연 목록의 `ids` 필터

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약:
  - `AdminPerformanceController.adminPerformances`에 선택 파라미터 `ids`를 추가한다. 반복 쿼리 파라미터로 받고 최대 50개이며, 초과하면 400이다.
  - `AdminPerformanceFilter`와 `AdminPerformanceQueryRepository`에서 다른 필터와 AND로 적용한다.
  - 기존 커서·`size` 동작은 그대로 둔다.
  - OpenAPI 스냅샷을 갱신한다. 모듈 의존은 바뀌지 않으므로 `ModularityTests` 통과만 확인한다.
- 테스트 경계와 선례: `AdminPerformanceIntegrationTests`에 추가한다. 확인할 것:
  - `ids`로 지정한 공연만 반환한다. 없는 ID는 무시한다.
  - 다른 필터와 함께 적용된다.
  - 51개 이상이면 400이다.
- AC:

  ```bash
  UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :core:test --tests '*OpenApiContract*'
  ./scripts/agent/test/run-tests.sh :core:test --tests '*AdminPerformance*' --tests '*OpenApiContract*' --tests '*Modularity*'
  ```

### T6. BFF 경계 스키마와 관리자 판매 통계 조합

- [ ] 완료
- Blocked by: T3, T5
- 변경 범위와 제약:
  - `pnpm --dir web run api:generate`로 생성 코드를 갱신한다([ADR 0047](../../adr/0047-openapi-codegen-for-bff-boundary.md)).
  - `web/src/server/api/admin.ts`에 일별 통계, 공연 순위, `ids` 공연 조회 호출을 추가한다. 호출 방식은 기존 관리자 정산 호출을 따른다.
  - `web/src/server/aggregate/admin-sales.ts`를 만든다.
    - 일별 통계와 공연 순위를 병렬로 조회한다.
    - 순위의 공연 ID로 제목을 한 번 조회해 붙인다.
    - `performanceId`가 있으면 그 공연의 제목도 함께 조회한다.
    - 실패 처리
      - 제목 조회가 실패하면 제목 없이 ID만 둔다. `section.ts`의 `optional`로 처리한다.
      - 통계 조회 실패는 섹션별로 `unavailable`이다.
      - 세션 만료(`SessionExpiredError`)는 기존 조합 함수처럼 전파한다.
- 테스트 경계와 선례: 선례는 `admin-dashboard.test.ts`, `admin.test.ts`이고 vitest로 확인한다.
  - 스키마 파싱: 통계 응답을 파싱한다. `schedules`가 없거나 빈 배열인 경우를 다룬다.
  - 조합:
    - 전부 성공한 경우
    - 제목 조회만 실패한 경우
    - 순위만 실패한 경우
    - 세션 만료를 전파하는 경우
  - `api-contract.test.ts`의 생성 코드 drift 검사가 통과한다.
- AC:

  ```bash
  pnpm --dir web run api:generate && git diff --exit-code -- web/src/server/api/generated
  ./scripts/agent/test/web-check.sh
  ```

  첫 줄은 생성 결과를 커밋한 뒤 다시 실행해 diff가 없는지 확인한다.

### T7. 관리자 판매 통계 화면

- [ ] 완료
- Blocked by: T6
- 변경 범위와 제약:
  - 관리자 메뉴에서 `정산` 다음에 `판매 통계`(`/admin/sales`)를 추가한다.
  - `web/src/app/admin/sales/page.tsx`
    - 필터
      - 기간 기본값은 최근 30일이다(KST 전일까지).
      - 공연 ID는 선택 입력이다.
      - 기간 오류(400)는 폼 오류로 표시한다.
    - "전일까지 집계" 안내를 표시한다.
    - 일별 추이: 순판매액 차트와 일별 표를 보여 준다. 표 필드는 판매·환불 건수, 매수, 매수 미상, 금액이다.
    - 공연 순위 표: 제목(실패 시 ID)을 보여 주고, 행을 누르면 같은 화면의 `performanceId` 필터로 이동한다.
    - `performanceId`가 있으면 회차별 내역 표를 보여 준다. 회차는 ID로 표시하고 `/admin/performances/{id}` 회차 화면으로 연결한다.
    - 섹션 하나가 실패하면 그 섹션에만 조회 실패를 표시한다.
  - 필터 변환은 `admin-filters.ts`에 추가한다. 차트는 기존 `SettlementTrend`의 구현 방식을 우선 재사용하거나 따른다.
  - [프런트엔드 지침](../../rules/frontend.md)의 토큰·프리미티브 규칙을 따른다.
- 테스트 경계와 선례:
  - 필터 변환은 `admin-filters.test.ts`에 추가해 확인한다(기간 기본값의 KST 전일, 빈 값 제거, 잘못된 ID 제거).
  - 화면은 `web-check.sh --build`로 타입과 빌드를 확인한다.
  - 브라우저 확인은 [프런트엔드 리뷰 지침](../../rules/frontend-review.md)의 headless 캡처로 한다.
    - 데스크톱·모바일 너비
    - 공연 선택 상태
    - 섹션 일부 실패 상태
  - Playwright E2E는 추가하지 않는다.
- AC:

  ```bash
  ./scripts/agent/test/web-check.sh --build
  ```

### T8. 문서와 로드맵

- [ ] 완료
- Blocked by: T2, T3, T4, T5, T7
- 변경 범위와 제약:
  - [Batch](../../architecture/batch.md)
    - Job 표에 `dailySalesStatsJob`을 추가한다.
    - 집계 규칙과 실행 명령을 적는다.
  - [architecture.md](../../architecture.md): `settlement`·`settlement-batch` 행과 Batch 절에 판매 통계 Job을 반영한다.
  - [ERD](../../architecture/erd.md): `booking_sale.seat_count`와 `daily_sales_stats`를 반영한다.
  - [API 규약](../../architecture/api-conventions.md)
    - Gateway 라우트 표에 `/api/v1/admin/sales-stats/**`를 추가한다.
    - 관리자 API 표에 통계 2개와 공연 `ids` 필터를 추가한다.
  - [integrations.md](../../architecture/integrations.md): BFF의 판매 통계 조합과 제목 조회 실패 처리를 적는다.
  - [runbook](../../runbook.md)
    - Batch 파라미터 표와 실행 예시에 `dailySalesStatsJob`을 추가한다.
    - 지연 이벤트 재계산 절에서 정산과 함께 통계도 같은 날짜로 재실행한다고 적는다.
  - [로드맵](../../roadmap.md)
    - 별도 구현 항목에 이 계획을 완료 상태(`[x]`)로 추가한다.
    - 우선 처리 순서 표에서 "판매 통계 집계 Batch" 행을 제거한다.
- 테스트 경계와 선례: 문서 링크·표기 검사로 확인한다.
- AC:

  ```bash
  ./scripts/agent/docs/check-docs.sh docs/architecture.md docs/architecture/batch.md docs/architecture/erd.md docs/architecture/api-conventions.md docs/architecture/integrations.md docs/runbook.md docs/roadmap.md docs/adr docs/glossary.md docs/workflow/plans/2026-12-01-sales-stats-batch.md
  ```

## 최종 검증

시작 SHA부터 HEAD까지의 변경에 대해 실행한다.

```bash
./scripts/agent/test/verify-changed.sh
./scripts/agent/test/run-tests.sh
./scripts/agent/test/web-check.sh --build
```

전체 E2E(Batch E2E 기준선 포함)는 PR의 CI에서 확인한다. 로컬 E2E는 실행하지 않는다.
