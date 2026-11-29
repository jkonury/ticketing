---
status: approved
approved_at: 2026-11-29T23:50:09+09:00
---

# 결제 재개

## 목표와 근거

[구현 로드맵](../../roadmap.md)의 별도 구현 항목 "결제 재개"다. 결제를 요청하지 않은 채 결제 화면을 떠난 예매 대기를 남은 선점 시간 안에 다시 결제할 수 있게 한다. 용어는 [용어사전](../../glossary.md)의 결제 재개를 따른다. ADR은 쓰지 않는다. 화면 흐름만 바뀌어 되돌리기 쉽고, 선점 시간([ADR 0007](../../adr/0007-seat-hold-redis-then-db.md)), 결제 멱등, 입장 토큰 규칙은 그대로다.

현황(2026-11-29):

- core는 결제 재개를 이미 허용한다. `POST /api/v1/bookings/{id}/payments`는 입장 토큰 없이 Gateway를 통과하고(`GatewayRoutes.kt`), `RequestPaymentService`는 소유자의 `PENDING` 예매를 `expiresAt` 전까지 받는다. 이미 요청한 예매의 재요청은 현재 상태를 반환한다([ADR 0044](../../adr/0044-sales-close-and-payment-retry.md) 결정 3).
- web의 결제 화면은 `BookingFlow`의 클라이언트 상태에만 있다. 새로고침하거나 다른 페이지로 이동하면 화면을 되찾을 수 없다. 마이페이지의 `PENDING` 카드에는 취소 버튼만 있다.
- 목록 응답에는 `expiresAt`·`paymentRequestedAt`이 없고, 상세 응답에는 `scheduleId`·`paymentRequestedAt`이 없다. 미결제 정리 배치가 돌기 전에는 선점이 끝난 예매도 `PENDING`으로 보인다.
- `CouponPanel`은 처음 그릴 때 예매에 적용된 쿠폰을 읽지 않는다. 쿠폰을 적용한 예매로 결제를 재개하면 정가가 표시된다.

끝나면 다음이 관찰된다.

- 결제 화면은 `/bookings/[id]/payment`에 있고, 새로고침해도 남은 시간과 적용한 쿠폰이 유지된다.
- 마이페이지에서 결제를 재개할 수 있는 예매에 "결제하기"가 보이고, 거기서 결제해 예매를 확정할 수 있다.

## 범위

- 포함
  - core 예매 응답에 필드 추가: 목록에 `expiresAt`·`paymentRequestedAt`, 상세에 `scheduleId`·`paymentRequestedAt`. OpenAPI와 BFF 생성 코드 재생성.
  - 결제 화면 경로 `/bookings/[id]/payment` 신설. 예매를 생성하면 이 경로로 이동한다. 다른 회원의 예매나 없는 ID는 404다.
  - 결제 화면의 진입 상태별 분기:
    - `PENDING`·결제 요청 전·선점 시간 남음: 결제 화면
    - `PENDING`·결제 요청 후: 결제 처리 중 표시와 결과 폴링
    - `CONFIRMED`: 완료 화면
    - `EXPIRED`·`CANCELLED`, 또는 선점 시간이 지난 `PENDING`: 결제할 수 없다는 안내와 마이페이지 링크
  - 만료 다이얼로그의 "좌석 다시 선택하기"와 취소 버튼은 `/booking/{scheduleId}`로 이동한다.
  - 서버 렌더링 때 예매 상세의 금액·쿠폰을 초기값으로 쓴다. 쿠폰이 `RESERVING`이면 폴링을 이어 간다.
  - 화면 데이터는 예매 상세를 필수로, 회차·공연 정보(포스터·공연장)를 `optional`로 조합한다. `serverTime`은 BFF 시각이다.
  - 마이페이지 카드: 결제를 재개할 수 있는 예매에 주 버튼 "결제하기"와 보조 버튼 "취소", 고정 시각 안내("HH:mm까지 결제할 수 있어요")를 둔다. 결제를 요청한 뒤의 `PENDING`은 지금처럼 결제 상태 배지만 보인다.
  - 결제 재개 판단 조건: `PENDING`, `paymentRequestedAt` 없음, 서버 시각 기준 `expiresAt` 전. 마이페이지와 결제 화면이 같은 조건을 쓴다.
- 범위 밖
  - 선점 시간 연장·재시작
  - 같은 회차 예매 페이지에 다시 들어올 때의 안내, 헤더 같은 전역 알림
  - 마이페이지 목록의 실시간 카운트다운
  - 결제 실패·만료 예매를 다시 결제하는 것(새 예매로 처리)

## task

### T1. core 예매 응답 필드 추가

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: `BookingController`의 `BookingSummaryResponse`에 `expiresAt`·`paymentRequestedAt`, `BookingDetailResponse`에 `scheduleId`·`paymentRequestedAt`을 추가한다. 조회 결과(`BookingSummaryView`, `BookingDetailView`)와 jOOQ 조회에 필요한 컬럼을 더한다. 필드 추가만 하고 기존 필드는 유지한다. 스펙과 BFF 생성 코드를 갱신한다.
- 테스트 경계와 선례: HTTP 공개 경계. `BookingReadApiIntegrationTests`에 결제 요청 전·후 예매의 새 필드 값을 검증한다.
- AC:
  - `./scripts/agent/test/run-tests.sh :core:test --tests "*BookingReadApiIntegrationTests"`가 통과한다.
  - `UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :core:test :payment:test :settlement:test :realtime:test` 뒤 `pnpm --dir web run api:generate`를 실행하고, `pnpm --dir web run api:check`가 통과한다.

### T2. 결제 화면 경로 분리

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약: `web/src/app/bookings/[id]/payment/page.tsx`를 만들고 `Payment`·`BookingDone`을 옮겨 쓴다. BFF 상세 라우트(`/api/bookings/[id]`)가 새 필드를 전달한다. `BookingFlow`는 예매를 생성하면 결제 화면으로 이동한다. 진입 상태별 분기, 만료·취소 뒤 `/booking/{scheduleId}` 이동, 쿠폰 초기값 복원(`RESERVING`이면 폴링 재개)을 구현한다. 예매 페이지를 떠날 때 대기열에서 나가는 동작은 유지한다.
- 테스트 경계와 선례: 결제 화면 컴포넌트와 페이지 조합. `booking-flow.test.tsx`, `coupon-panel.test.tsx`, `server/api/routes.test.ts`. 상태별 네 가지 분기, 쿠폰 `APPLIED`·`RESERVING` 초기값, 예매 생성 후 이동, 다른 회원 예매 404를 검증한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.

### T3. 마이페이지 결제하기

- [ ] 완료
- Blocked by: T2
- 변경 범위와 제약: `features/my/booking-list.tsx`의 결제 재개 가능 카드에 "결제하기"·"취소"·고정 시각 안내를 둔다. 판단 조건은 T2의 결제 화면과 같은 함수를 쓴다. 판단 기준 시각은 BFF 서버 시각이다.
- 테스트 경계와 선례: 마이페이지 조합(`server/aggregate/aggregate.test.ts`)과 목록 컴포넌트. 결제 요청 전, 결제 요청 후, 선점 시간 경과, `CONFIRMED` 카드의 버튼 노출을 검증한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.

### T4. 웹 E2E 갱신

- [ ] 완료
- Blocked by: T3
- 변경 범위와 제약: `web/e2e/booking-flow.spec.ts`, `coupon-flow.spec.ts`를 새 결제 화면 URL에 맞춘다. "결제 화면을 떠났다가 마이페이지에서 결제를 재개해 확정"하는 시나리오 1개를 추가한다.
- 테스트 경계와 선례: 브라우저 E2E. 기존 `booking-flow.spec.ts`.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다(타입·린트).
  - 실행 결과는 PR의 CI `Web E2E`에서 확인한다.

## 최종 검증

- 시작 SHA부터 HEAD까지 `./scripts/agent/test/verify-changed.sh`를 실행한다.
- JVM 변경이 있으므로 `./scripts/agent/test/run-tests.sh`를 필터 없이 실행한다.
- 웹 E2E와 백엔드 E2E 결과는 PR의 CI에서 확인한다. 로컬 E2E는 실행하지 않는다.
