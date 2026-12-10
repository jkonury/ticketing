---
status: approved
approved_at: 2026-12-10T16:39:46+09:00
---

# web 코드 가독성·유지보수성 정리

## 목표와 근거

[UI 로드맵](../../ui/roadmap.md)의 후속 완성도 개선이다. 2026-12-10 web 코드 리뷰에서 기능을 붙이며 쌓인 반복 코드와 드러나지 않는 관례를 찾았다. 화면 동작과 BFF의 보안 경계([frontend.md](../../rules/frontend.md))는 그대로 두고, 같은 일을 하는 코드를 한곳에 모아 이름을 붙인다.

끝났을 때 관찰할 결과:

- 화면 문구가 해요체로 통일된다. 관리자 Server Action 오류에만 `(CODE)` 표기가 일관되게 붙는다.
- 금액·건수 표기는 `lib/money.ts`의 함수로만 만든다.
- 클라이언트의 BFF 호출과 세션 만료 이동은 `features/bff/` 한 곳에서 처리한다.
- 쿠폰 적용·해제와 예매 조회 Route Handler가 같은 금액 응답 형식을 돌려주고, 서버와 클라이언트가 같은 스키마를 쓴다. 좌석 한도 4는 한 곳에 둔다.
- 변경 Route Handler와 관리자 Server Action의 CSRF·권한·오류 처리 골격이 래퍼로 강제된다.
- 콜백 ref로 구현한 마운트 작업이 이름 있는 훅으로 드러난다. `useEventStream`의 handlers 갱신이 호출처의 ref 작성 방식에 의존하지 않는다.
- `Queue` 상태가 판별 유니온으로 표현되고, `seat-grid.tsx`는 레이아웃 계산과 키보드 이동 훅으로 나뉜다.

## 합의된 결정

| 항목 | 결정 |
|---|---|
| 범위 | 리뷰의 개선 10개 항목을 한 계획에 담는다. 기계적 정리를 앞에, 구조 변경을 뒤에 둔다. |
| 세션 만료 처리 | 공용 호출기는 타입 있는 `BffError`만 던진다. `useBffCall` 훅이 `SESSION_EXPIRED`를 받으면 `router.push('/login')` 뒤 오류를 다시 던져 호출처의 상태 정리를 유지한다. |
| 오류 코드 표기 | `/admin` 화면의 Server Action 오류 문구에는 모두 `(CODE)`를 붙인다. 사용자·주최자 화면 문구에는 붙이지 않는다. |
| 로드맵 | UI 로드맵 "후속 완성도 개선"에 이 묶음을 추가한다. |
| 공용 클라이언트 호출기 위치 | 여러 기능이 쓰는 클라이언트 로직이므로 `features/stream/`과 같은 층인 `features/bff/`에 둔다. 새 최상위 디렉터리는 만들지 않는다. |
| 응답 계약 위치 | 서버·클라이언트가 함께 쓰는 Zod 스키마와 상수는 `lib/booking-contract.ts`에 둔다. 백엔드 타입을 받는 매퍼는 `server/api/`에 둔다. |
| 동작 보존 | 화면 결과, 접근성 이름, `aria-live` 문구와 알림 횟수, 멱등 키 재사용, CSRF 검증은 바꾸지 않는다. 바뀌는 것은 문구(T1), BFF 내부 응답 형식(T6), 헤더 높이를 CSS 변수로 옮기는 것(T4)뿐이다. |
| 검증 | 매 task `web-check.sh`. 시각에 영향이 있는 T4·T10만 12-seats 캡처를 확인한다. 시각 회귀 기준 이미지(01·03·04·05·13)는 바뀌지 않을 것으로 예상하며, 바뀌면 PR CI 후보로만 갱신한다. |

## 범위

- 포함: `web/src`의 `features/`, `components/`, `app/`, `lib/`, `server/api/route-utils.ts`, `server/api/gateway-client.ts`, `app/globals.css`와 관련 테스트. [UI 로드맵](../../ui/roadmap.md).
- 범위 밖: 생성 코드(`server/api/generated`), 백엔드 API와 이벤트, 새 라이브러리, 화면 디자인 변경, `useEventStream`의 재연결·오류 분류 로직, 사용자 화면(`app/page.tsx`, `app/my`)의 페이지네이션, `features/organizer/poster-upload.ts`의 업로드 호출, ESLint 규칙 변경(`useEffect` 금지 유지).

## task

### T1. 화면 문구 해요체 통일과 관리자 오류 코드 표기

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: `features/booking/error-messages.ts`, `features/my/`(my-coupons, cancel-button, booking-list), `features/coupons/claim-list.tsx`, `features/admin/actions.ts`, `features/admin/coupon-actions.ts`, `features/organizer/actions.ts`, `app/booking/[scheduleId]/{loading,error}.tsx`, `app/admin/layout.tsx`, `app/admin/coupons/[id]/page.tsx`, `app/organizer/page.tsx`, `app/organizer/new/page.tsx`의 "~습니다" 문구를 해요체로 바꾼다. `/admin` Server Action(actions, suspension, cancellation, coupon, queue-window)의 오류 문구는 모두 `(CODE)`로 끝나게 맞춘다. 일반 실패는 `(UNKNOWN)`이다. 주최자 문구에서는 코드를 뺀다. 오류 코드와 분기는 바꾸지 않는다. 문구를 검사하는 테스트(`booking-list.test.tsx:35`, `coupon-panel.test.tsx:143`, admin 액션 테스트)는 새 문구로 고친다.
- 테스트 경계와 선례: 화면 문구는 기존 컴포넌트 테스트로 확인한다. 관리자 Server Action은 `suspension-actions.test.ts`처럼 액션 함수를 호출하고 반환 `message`를 검사한다. 각 액션 테스트에 오류 문구가 `/\([A-Z_]+\)$/`로 끝나는지 확인하는 단언을 추가한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rnE '니다|습니까' web/src/app web/src/features web/src/components --include='*.ts' --include='*.tsx' | grep -v '\.test\.'`의 결과가 없다.

### T2. 금액·건수 표기 통일

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: `lib/money.ts`에 `formatCount`(`1,234건`)를 추가한다. `seat-grid.tsx:19`의 `won`, `app/organizer/page.tsx:17`, `app/admin/bookings/[id]/page.tsx:36`의 지역 정의를 지우고 `formatWon`을 쓴다. 인라인 `toLocaleString('ko-KR')` 금액·건수를 모두 `formatWon`/`formatCount`로 바꾼다. `app/admin/sales/page.tsx:202`와 `app/admin/settlements/page.tsx:223`의 `AmountAndCount`를 `features/admin/amount-and-count.tsx` 하나로 합친다(건수는 선택값). `seat-grid.tsx`의 `won` export를 쓰는 테스트는 `formatWon`으로 옮긴다. 표시 문자열은 바꾸지 않는다.
- 테스트 경계와 선례: `lib/datetime.test.ts`처럼 `lib/money.test.ts`를 새로 만들어 `formatWon`, `formatCount`, `priceRange`를 검사한다. 화면은 기존 테스트(`seat-grid.test.tsx`, `payment-page.test.tsx`, `coupon-panel.test.tsx`, `server/aggregate/admin-*.test.ts`)가 그대로 통과해야 한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rn "toLocaleString('ko-KR')" web/src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' | grep -v 'web/src/lib/money.ts'`의 결과가 없다.

### T3. 관리자 화면의 ID 파서와 다음 페이지 링크 공통화

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: `features/admin/admin-filters.ts`에 폼·검색 파라미터용 Zod 필드 `positiveIdField`(`parsePositiveId`를 감싼 것)를 두고, 각자 재정의한 `suspension-actions.ts:21`, `queue-window-actions.ts:16`, `cancellation-actions.ts:201`, `coupon-actions.ts`의 `idOf`를 이것으로 바꾼다. `server/api/route-utils.ts`의 `positiveId`는 JSON 본문의 숫자도 받으므로 그대로 둔다. `nextPageHref(path, filters, cursor)`와 `NextPageLink` 컴포넌트를 `features/admin/`에 만들고 `app/admin/{bookings,members,audit-logs,performances,coupons,settlements}/page.tsx`와 `app/admin/coupons/[id]/page.tsx`의 검색 파라미터 재구성과 "다음 페이지" 링크를 옮긴다. 쿼리 키 이름과 순서, `nextCursor`가 없을 때 링크를 숨기는 동작은 보존한다.
- 테스트 경계와 선례: `admin-filters.test.ts`에 `nextPageHref`(빈 필터 생략, 커서 포함)와 `positiveIdField`(공백·음수·지수 표기 거부) 사례를 추가한다. 액션 테스트는 그대로 통과한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rn '다음 페이지' web/src/app/admin`의 결과가 없다.
  - `grep -rnE 'const positiveId = z|function idOf' web/src/features/admin`의 결과가 없다.

### T4. 매직 넘버와 작은 중복 정리

- [ ] 완료
- Blocked by: T2
- 변경 범위와 제약:
  - `globals.css`에 헤더 높이 변수 `--header-height`를 둔다(현재 `h-14`/`md:h-16`에 테두리 1px, 57px/65px). `site-header.tsx`, `seat-grid.tsx:408`의 `top-[57px] md:top-[65px]`, `revealSeat`의 `65`가 이 변수를 쓰게 한다.
  - `revealSeat`의 나머지 수치(`24`, `5`, `4`, `64rem`)에 이름을 붙인다.
  - `gateway-client.ts`의 `3000`, `30000`, `10000`, `5000`, `50`을 이름 있는 상수로 바꾼다. 토큰이 바뀌었는지 보는 중복 비교(92·133행)는 `tokensRotated`로 뽑는다.
  - `POLL_INTERVAL_MS`를 `coupon-shared.ts` 하나로 모으고 `payment-processing.tsx`가 가져다 쓴다.
  - `Seats`가 등급 색을 한 번만 계산해 `SeatGrid`와 `SeatSummary`에 넘긴다.
  - `PaymentScreen` props는 `server/aggregate/payment-page.ts`에 `PaymentPageView`(조합 함수 반환 타입)를 export하고 `import type`으로 쓴다.
  - 수치와 동작은 바꾸지 않는다.
- 테스트 경계와 선례: `gateway-client.test.ts`(갱신 single-flight, 30초 전 갱신, 타임아웃), `seat-grid.test.tsx`, `booking-flow.test.tsx`, `payment-page.test.tsx`가 그대로 통과한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rnE 'top-\[(57|65)px\]' web/src`의 결과가 없다.
  - 캡처 스택에서 `pnpm --dir web capture` 결과 12-seats의 세 폭 모두 가로 넘침·axe 위반·콘솔 오류가 없다. 구역 머리글의 sticky 위치가 변경 전 캡처와 같다.

### T5. 클라이언트 BFF 호출기와 `useBffCall`

- [ ] 완료
- Blocked by: T4
- 변경 범위와 제약:
  - `features/bff/client.ts`에 `bffFetch(path, method, body?)`와 `BffError(code, status, seatIds?)`를 둔다. 204는 `null`, 오류 응답은 `BffError`로 던진다. 본문을 해석하지 못하면 코드는 `UNKNOWN`이다.
  - `features/bff/use-bff-call.ts`의 `useBffCall()`은 `SESSION_EXPIRED`일 때 `/login`으로 이동한 뒤 오류를 다시 던진다.
  - 호출처를 옮긴다. `seats.tsx`, `queue.tsx`, `payment.tsx`, `payment-processing.tsx`, `coupon-panel.tsx`(`onSessionExpired` prop 제거), `coupons/claim-list.tsx`, `my/cancel-button.tsx`(직접 `fetch`)를 `useBffCall`로, `booking-flow.tsx`의 이탈 `DELETE`를 `bffFetch`로 바꾼다. 개별 `router.push('/login')`을 지운다.
  - 옮긴 뒤 `booking-shared.ts`에서 `call`, `codeOf`, `errorSchema`를 지운다. `seats.tsx`의 이중 파싱은 `BffError.seatIds`로 바꾼다.
  - `useEventStream`은 범위 밖이다. 요청 본문, 멱등 키 재사용, 오류 코드별 안내는 보존한다.
- 테스트 경계와 선례: 새 `features/bff/client.test.ts`는 `fetch`를 stub해 204, 오류 코드·`seatIds`, JSON이 아닌 오류 본문을 검사한다. `booking-flow.test.tsx`(선점 충돌, 입장 토큰 만료, 세션 만료 시 `/login` 한 번 이동), `coupon-panel.test.tsx`, `payment-page.test.tsx`, `booking-list.test.tsx`는 전역 `fetch`와 `next/navigation` mock으로 통과한다. 세션 만료 이동 테스트가 없는 화면(결제, 쿠폰 받기)에는 하나씩 추가한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rn "router.push('/login')" web/src/features | grep -v '\.test\.' | grep -v 'features/bff/' | grep -v 'features/stream/'`의 결과가 없다.
  - `grep -rnE 'export (async )?function (call|codeOf)\b' web/src/features/booking`의 결과가 없다.

### T6. 예매 금액 응답 계약과 좌석 한도 통일

- [ ] 완료
- Blocked by: T5
- 변경 범위와 제약:
  - `lib/booking-contract.ts`에 `MAX_SEATS_PER_BOOKING = 4`, 금액 응답 스키마 `bookingAmountSchema`(`status`, `listAmount`, `discountAmount`, `payableAmount`, `coupon`이 모두 필수, `coupon`만 nullable)와 타입을 둔다.
  - `server/api/booking-view.ts`(server-only)의 `toBookingAmount(detail)`가 백엔드 예매 상세를 이 형식으로 바꾼다. 현재 GET의 기본값 규칙을 옮긴다.
  - `GET /api/bookings/[id]`(기존 추가 필드 유지), 쿠폰 `PUT`/`DELETE`, `getPaymentPage`의 `initialAmount`가 이 매퍼를 쓴다.
  - 클라이언트는 `coupon-shared.ts`의 느슨한 `amountSchema` 대신 `bookingAmountSchema`를 쓴다. `payment.tsx:102-108`의 `??` 폴백 체인을 지운다.
  - 좌석 한도는 Route 스키마 `.max()`, `SEAT_LIMIT`, 두 안내 문구가 모두 이 상수에서 나오게 한다.
  - 쿠폰 Route가 백엔드 응답 원본(좌석 목록 등)을 브라우저로 내보내지 않게 된다.
- 테스트 경계와 선례: `server/api/routes.test.ts`에 쿠폰 `PUT`/`DELETE`와 `GET`의 응답 키가 같은 금액 형식인지, 백엔드 원본 필드(`seats` 등)가 없는지 확인하는 사례를 추가한다. `server/aggregate/aggregate.test.ts`의 결제 화면 조합, `coupon-panel.test.tsx`·`payment-page.test.tsx`의 fetch 응답 mock을 새 형식으로 고친 뒤 통과한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `pnpm --dir web run api:check`가 통과한다.
  - `grep -rnE '\.max\(4\)|최대 4(석|개)' web/src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' | grep -v '/generated/'`의 결과가 없다.

### T7. 변경 Route Handler와 관리자 Server Action 래퍼

- [ ] 완료
- Blocked by: T1, T3, T6
- 변경 범위와 제약:
  - `server/api/route-utils.ts`에 `mutationRoute(handler)`(`assertSameOrigin` 뒤 실행, 오류는 `errorResponse`)와 `queryRoute(handler)`를 추가한다. `app/api/` 아래 모든 Route Handler를 옮긴다. 변경 메서드(POST·PUT·DELETE)는 모두 `mutationRoute`를 쓴다.
  - `features/admin/admin-action.ts`(server-only)의 `runAdminAction({ forbidden, errors, fallback, work })`에 출처 검증, `requireAdmin`과 Forbidden 문구 변환, `withSessionRedirect`, `SessionExpiredError` 재전달, `ApiError` 코드 매핑을 모은다. `actions.ts`, `suspension-actions.ts`, `cancellation-actions.ts`, `queue-window-actions.ts`, `coupon-actions.ts`가 이를 쓴다. 중복된 `errorMessage`는 지운다.
  - 입력 검증 문구와 `revalidatePath` 대상은 각 액션에 남긴다.
- 테스트 경계와 선례: `routes.test.ts`에 변경 Route Handler 전체를 표로 돌며 다른 `Origin`이면 403, 미인증이면 `SESSION_EXPIRED` 401을 확인하는 사례를 추가한다(`csrf.test.ts` 선례). 기존 admin 액션 테스트는 `next/headers`, `require-admin`, `require-user` mock 그대로 통과해야 한다. 래퍼는 이 모듈들을 그대로 import한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rln 'assertSameOrigin' web/src/app/api`의 결과가 없다(래퍼만 호출한다).
  - `grep -rn 'requireAdmin()' web/src/features/admin | grep -v '\.test\.' | grep -v 'admin-action.ts'`의 결과가 없다.

### T8. 콜백 ref 마운트 작업을 이름 있는 훅으로

- [ ] 완료
- Blocked by: T5
- 변경 범위와 제약:
  - `features/booking/`에 훅 세 개를 만든다.
    - `useAbortableLoad(load)`: ref와 `retry`를 반환한다. `queue.tsx:390`과 `coupon-panel.tsx:397`의 AbortController·`queueMicrotask` 패턴을 대체한다.
    - `useLeaveQueueOnHide(scheduleId)`: `booking-flow.tsx:39`의 개발 모드 재실행 취소를 포함한다.
    - `useTimeouts()`: `seats.tsx`의 깜빡임 타이머 정리를 대체해 무관한 `div` ref를 없앤다.
  - `useEventStream`은 ref 콜백 `streamRef`를 반환하고, handlers를 렌더마다 최신값으로 읽게 내부에서 처리한다. 호출처가 `ref={streamRef}`처럼 안정된 함수를 넘겨도 최신 handlers가 쓰여야 한다.
  - 훅마다 정리 시점을 설명하는 "왜" 주석을 둔다. `useEffect` 금지 규칙은 유지한다.
- 테스트 경계와 선례: `use-event-stream.test.tsx`에 rerender로 handler를 바꾼 뒤 들어온 이벤트가 새 handler로 전달되는 사례를 추가한다. 이 사례는 변경 전 코드에서 안정된 ref를 넘기면 실패해야 한다. `booking-flow.test.tsx`(화면 이탈 시 대기열 `DELETE`, 다시 줄 서기, 쿠폰 다시 시도)와 `coupon-panel.test.tsx`가 통과한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rn 'queueMicrotask' web/src/features/booking | grep -v '\.test\.' | grep -v 'use-abortable-load.ts'`의 결과가 없다.
  - `grep -rn 'attach(' web/src/features | grep -v '\.test\.'`의 결과가 없다.

### T9. 대기열 상태 모델과 중첩 삼항 정리

- [ ] 완료
- Blocked by: T8
- 변경 범위와 제약: `queue.tsx`의 `waiting`, `showQueue`, `removed`, `error` 조합을 `phase`(`registering`, `waiting`, `removed`, `error`)가 있는 판별 유니온으로 바꾼다. 순번 표시 지연(1.6초)과 10초 간격 낭독은 유지한다. `seat-grid.tsx`의 `statusText`, `seats.tsx`의 `connectionStatus`, `queue.tsx`의 연결 안내 같은 중첩 삼항은 매핑 객체나 `switch`로 바꾼다. 문구와 `role`, 알림 횟수는 보존한다.
- 테스트 경계와 선례: `booking-flow.test.tsx`의 대기열 사례(대기 → 입장, 제외 → 다시 줄 서기, 재연결 중 입장, 등록 실패 오류, 순번 낭독)가 그대로 통과한다. 상태 전이에서 빠진 경우가 있으면 `booking-flow.test.tsx`에 추가한다.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.

### T10. 좌석 그리드 분리와 로드맵 기록

- [ ] 완료
- Blocked by: T9
- 변경 범위와 제약:
  - `seat-grid.tsx`의 구역·열 묶음과 위치 계산(141-171행)을 `use-seat-layout.ts`로 옮긴다.
  - roving 포커스·방향키 이동·구역 탭 이동(197-284행)과 `revealSeat`를 `use-seat-navigation.ts`로 옮긴다.
  - `seat-grid.tsx`에는 화면 구성만 남기고 500줄 미만으로 만든다. memo 경계(`SeatRows`, `SeatChip`)와 props 안정성은 유지한다.
  - UI 로드맵 "후속 완성도 개선"에 "web 코드 가독성 정리" 묶음을 추가하고 이 계획을 링크해 체크한다.
- 테스트 경계와 선례: `seat-grid.test.tsx`(방향키·Home/End, 구역 간 이동 뒤 포커스, 탭 키보드, 선택 보존, 스냅샷 전 잠금)가 그대로 통과한다. 레이아웃 계산은 `use-seat-layout`의 순수 부분을 `features/organizer/seats.test.ts`처럼 단위 테스트한다(열 정렬, 구역 순서).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `./scripts/agent/docs/check-docs.sh`가 통과한다.
  - `test "$(wc -l < web/src/features/booking/seat-grid.tsx)" -lt 500`이 성공한다.
  - 12-seats 캡처의 세 폭에서 가로 넘침·axe 위반·콘솔 오류가 없다.

## 최종 검증

```bash
./scripts/agent/test/verify-changed.sh <시작 SHA>..HEAD
./scripts/agent/test/web-check.sh --build
```

전체 E2E(예매·쿠폰 흐름, JWT 비노출)와 시각 회귀 결과는 PR의 CI에서 확인한다. 로컬 E2E는 실행하지 않는다.
