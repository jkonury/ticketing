---
status: approved
approved_at: 2026-12-02T20:31:56+09:00
---

# 오픈석 화면 개편: 포스터 중심 탐색과 촘촘한 예매 흐름

## 목표와 근거

[UI 로드맵](../../ui/roadmap.md)의 후속 개선이다. 방향은 [ADR 0061](../../adr/0061-poster-led-redesign.md)과 [개편 목업](../../ui/mockups/redesign.html)을 따르고, 명시하지 않은 좌석 규칙은 [ADR 0059](../../adr/0059-concise-booking-ui.md)를 따른다.

끝났을 때 관찰할 결과:

- 공연 목록 첫 화면이 추천 공연 포스터 Hero와 썸네일 레일로 시작하고, 카드에는 제목이 한 번만 나온다.
- 공연 상세의 머리글에서 기간·공연장·회차 수·가격 범위를 보고, 예매 패널에서 날짜와 회차를 고른 뒤 버튼 하나로 예매한다.
- 좌석 등급을 범례 없이 색으로 구분하고, 좌석이 무대 아래 가운데에 놓인다. 흐름 머리글 덕분에 1440×900에서 좌석 그리드 첫 행이 스크롤 없이 보인다.
- 결제에서 쿠폰을 고르면 서버가 준 정가·할인·결제 금액이 주문 요약에 바로 보인다.
- 마이페이지에서 예정·지난·취소 예매를 탭으로 나눠 보고, 주최자는 공연 단위로 묶인 판매 현황을 본다.

## 합의된 결정

| 항목 | 결정 |
|---|---|
| 범위 | 목업의 화면 8개를 모두 반영한다(ADR 0061). |
| 목록 데이터 | 목록 API를 바꾸지 않는다. 카드에는 첫 회차 일시와 D-day를 표시하고, 공연 기간과 장르별 개수는 표시하지 않는다. |
| 추천 레일 | 첫 페이지 결과에서 기존 선정 순서(포스터와 회차가 있는 공연 우선)로 최대 4건을 고른다. 추천한 공연은 목록에서 제외한다. 2건 미만이면 레일을 숨긴다. |
| 마이 탭 | core `GET /api/v1/bookings/me`에 선택 파라미터 `view=UPCOMING|PAST|CANCELLED`를 추가한다. 생략하면 지금처럼 전체를 반환한다. 커서와 정렬(예매 ID 내림차순)은 유지한다. 탭별 개수는 표시하지 않는다. |
| 미니맵 | 무대 표시 아래 구역 버튼 그룹. 기존 구역 순서를 따르고 도면을 흉내 내지 않는다. 탭 키보드 동작(좌우 방향키, roving)을 유지한다. |
| 등급 색 | 채움 + 진한 테두리 쌍 5개(분홍·주황·청록·파랑·라임). 배정 함수는 좌석 화면과 상세 화면이 공유한다. |
| 쿠폰 | 라디오 선택 즉시 기존 적용·해제 API를 호출하고 응답 금액을 표시한다. 요청 중에는 쿠폰 선택과 결제 버튼을 잠근다. 실패하면 이전 선택으로 되돌리고 안내한다. |
| 진행 단계 | 대기열·좌석·결제는 흐름 머리글에 표시하고 `aria-current="step"`을 유지한다. 완료 화면에서는 뺀다. |
| 헤더 | 데스크톱 헤더 구성은 유지하고, 목록·상세에서는 어두운 Hero 위 투명 변형을 쓴다. 모바일은 하단 탭 막대(공연·내 예매·계정)를 추가한다. 계정 탭은 기존 계정 시트를 연다. |
| 검증 | task마다 320·390·1440px 캡처, axe, `web-check.sh`. 전후 캡처를 보여 드리고 승인받은 뒤 다음 task로 간다. 반복은 task당 최대 3회. 시각 회귀 기준 이미지는 PR CI가 만든 후보로만 갱신한다. |

## 범위

- 포함: `web/src`의 토큰, 레이아웃, 목록·상세·대기열·좌석·결제·완료·마이페이지·주최자 대시보드, 관련 단위·컴포넌트 테스트와 E2E·캡처의 선택자·문구. core `bookings/me` 필터와 OpenAPI 스펙·BFF 생성 스키마. [UI 가이드](../../ui-guide.md), [UI 로드맵](../../ui/roadmap.md), [API 규약](../../architecture/api-conventions.md), [연동 문서](../../architecture/integrations.md).
- 범위 밖: 목록 API 확장(공연 기간, 장르별 개수), 공연장 구역 배치 데이터, 관리자 화면 구조 변경(토큰 변경에 따른 표시 확인만), 로그인·회원 가입의 구조 변경, 새 UI·상태 관리 라이브러리, 시드 스크립트 변경, 다크 테마.

## task

### T1. 토큰과 등급 색 배정 공유

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: `web/src/app/globals.css`의 `--color-seat-grade-1..5`를 목업 값으로 바꾸고 `--color-seat-grade-*-line`과 `--color-ink`, `--color-ink-2`, `--color-on-ink`, `--color-on-ink-muted`를 추가한다. `features/booking/seat-grid.tsx`의 등급 색 배정 함수를 `lib/`의 순수 함수로 옮겨 상세 화면에서도 쓸 수 있게 하고, 좌석 칩에 테두리 토큰을 적용한다. 배정 규칙, 상태 표현(내 선택·선점·판매), 좌석 크기는 바꾸지 않는다. 체크·빗금·X의 대비를 새 색마다 확인한다.
- 테스트 경계와 선례: `seat-grid.test.tsx`의 색 배정 세 경우(가격순, 동가 이름순, 팔레트 초과)가 옮긴 함수로 그대로 통과한다. `components/ui/primitives.test.tsx`.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 캡처 스택의 `cd web && pnpm capture --project desktop` 결과 12-seats에 axe 위반·콘솔 오류가 없다.

### T2. 공통 헤더 변형과 모바일 하단 탭 막대

- [x] 완료
- Blocked by: T1
- 변경 범위와 제약: `components/layout/site-header.tsx`, `header-nav.tsx`에 어두운 Hero 위에서 쓰는 투명 변형을 추가한다. 모바일(`md` 미만)에 하단 탭 막대(공연·내 예매·계정)를 추가하고, 계정 탭은 기존 계정 시트를 연다. 역할별 메뉴 노출은 `nav-links.ts`의 규칙을 따른다. 좌석 화면의 하단 고정 바와 겹치지 않도록 예매 흐름 화면에서는 탭 막대를 숨긴다. Safe Area를 적용한다.
- 테스트 경계와 선례: `components/layout/header-nav.test.tsx`(역할별 메뉴, 비로그인 링크, 탭 막대의 현재 위치 `aria-current`).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 11-header-menu와 01-home 캡처의 390·320px에서 탭 막대가 본문 마지막 요소를 가리지 않는다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T3. 공연 목록: 추천 Hero 레일과 카드

- [x] 완료
- Blocked by: T2
- 변경 범위와 제약: `app/page.tsx`의 Hero를 추천 공연 포스터 블러 배경으로 바꾸고 최대 4건 레일을 둔다. 레일 전환은 클라이언트 최소 단위로 하고 `useEffect` 없이 구현한다. 자동 전환은 하지 않는다. `features/performance/performance-card.tsx`를 테두리 없는 카드와 D-day 배지로, `components/ui/poster.tsx`의 생성 포스터를 하단 띠 없는 타이포그래피로 바꾼다. 장르 칩, 커서 페이지네이션, 장르 선택·다음 페이지에서 Hero를 숨기는 규칙, 공연명 2줄 제한, 링크 접근성 이름은 유지한다.
- 테스트 경계와 선례: `app/page.test.tsx`(추천 0·1·2·5건일 때 레일 표시와 목록 제외), `components/ui/poster.test.tsx`(대체 그래픽 결정성), D-day 계산은 서울 시간 기준 단위 테스트.
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 01-home 캡처에서 세 폭 모두 가로 넘침·axe 위반이 없고, 1440px 목록이 4열이다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T4. 공연 상세: 머리글과 예매 패널

- [x] 완료
- Blocked by: T1, T2
- 변경 범위와 제약: `features/performance/performance-detail.tsx`에 포스터 블러 머리글과 핵심 정보 4개(기간은 회차 목록에서, 회차 수, 가격 범위, 공연장)를 둔다. 예매 패널을 날짜 → 회차(잔여 좌석 막대) → 예매 버튼 하나로 바꾼다. 매진·잔여 좌석 확인 불가·회차 미정 표시와 내 예매 안내는 유지한다. `server/aggregate/performance-detail.ts`에서 `getSeats`로 등급별 구역과 공연장 구역 수·좌석 수를 계산해 부가 데이터로 내린다. 실패하면 해당 부분만 비우고 "조회 실패"를 빈 값과 구분한다. 가격표에는 T1의 등급 색 배정을 쓴다. 모바일 순서(회차, 가격, 소개)는 유지한다.
- 테스트 경계와 선례: `server/aggregate/aggregate.test.ts`(좌석 조회 실패 시 부분 실패, 401 전파), `performance-detail.test.tsx`(날짜 선택에 따른 회차와 버튼 문구, 매진 시 비활성).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 02-performance 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T5. 흐름 머리글과 대기열

- [ ] 완료
- Blocked by: T2
- 변경 범위와 제약: `features/booking/booking-progress.tsx`와 `booking-flow.tsx`의 큰 제목과 네 칸 단계를 포스터 썸네일·공연명·일시·단계의 한 줄 흐름 머리글로 바꾸고, 모바일은 진행 막대로 표시한다. 포스터 URL은 기존 조합 데이터에서 가져오고, 없으면 생성 포스터를 쓴다. `queue.tsx`를 중앙 카드(공연 정보, 순번, 앞 인원, 진행률, 연결 상태, 새로고침 안내)로 바꾸고 진행 막대에 최소 폭을 둔다. 순번 모션, 보조기술 알림 간격, 입장 만료 안내, `NOT_REQUIRED` 시 대기열 완료 표시를 유지한다.
- 테스트 경계와 선례: `booking-flow.test.tsx`(단계와 `aria-current`, `NOT_REQUIRED`, 입장 만료 안내).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 캡처 스택의 `CAPTURE_QUEUE=1 pnpm capture` 결과 20-queue의 세 폭에서 axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T6. 좌석 선택: 무대·구역 그룹과 요약 패널

- [ ] 완료
- Blocked by: T1, T5
- 변경 범위와 제약: `seat-grid.tsx`의 구역 탭을 무대 표시 아래 구역 버튼 그룹으로 바꾸고, 좌석 그리드를 무대 아래 가운데에 놓고 행 번호를 양쪽에 둔다. 가로 스크롤 단서와 고정 행 번호는 유지한다. `seat-summary.tsx`에 남은 선택 수 빈 슬롯을 두고 등급 색 점을 표시한다. 모바일 하단 바에 선택 좌석 칩을 둔다. roving tabindex, 방향키 이동, 구역 전환 시 선택 보존, 4석 제한 안내, 연결 상태 줄, 충돌 안내, 멱등 키 재사용, 스냅샷 전 잠금을 보존한다.
- 테스트 경계와 선례: `seat-grid.test.tsx`(구역 버튼의 방향키 전환과 선택 가능 좌석 수, 좌석 접근성 이름), `booking-flow.test.tsx`(해제 버튼, 중복 제출 방지).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 12-seats 캡처에서 1440×900 첫 화면에 좌석 첫 행이 보이고, 390px 하단 바가 마지막 좌석을 가리지 않으며, 세 폭 모두 조작 대상 크기·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T7. 결제: 2열 레이아웃과 쿠폰 라디오

- [ ] 완료
- Blocked by: T5
- 변경 범위와 제약: `payment-screen.tsx`를 왼쪽 좌석·쿠폰, 오른쪽 고정 주문 요약(포스터, 정가·할인·결제 금액, 결제 버튼, 취소)으로 바꾸고, 모바일에서는 요약을 아래에 두고 결제 버튼을 하단에 고정한다. 남은 시간은 상단 띠로 옮기고 60초 앰버 전환, 한 번 알림, 만료 다이얼로그를 유지한다. `coupon-panel.tsx`의 셀렉트와 적용 버튼을 라디오 카드로 바꾸고, 선택 즉시 기존 적용·해제 경로를 호출해 응답의 `listAmount`·`discountAmount`·`payableAmount`를 표시한다. 요청 중 잠금, 실패 시 이전 선택 복원, 불러오는 중·쿠폰 없음·조회 실패의 구분을 유지한다. 결제 멱등 키 규칙과 결제 실패 안내는 바꾸지 않는다.
- 테스트 경계와 선례: `coupon-panel.test.tsx`(선택·해제 호출, 실패 복원, 요청 중 잠금), `payment-page.test.tsx`(금액 표시는 서버 응답 기준, 만료 안내).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 13-payment 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T8. 예매 완료 티켓

- [ ] 완료
- Blocked by: T5
- 변경 범위와 제약: `booking-done.tsx`에서 진행 단계를 빼고 완료 안내와 어두운 본권·흰 스텁의 티켓 카드(포스터, 공연명, 일시, 공연장, 좌석, 예매 번호, 매수, 결제 금액)로 바꾼다. QR은 넣지 않는다. 주 행동은 `내 예매 보기`, 보조는 `다른 공연 보기`다. 모바일에서는 스텁을 본권 아래로 내린다.
- 테스트 경계와 선례: `booking-flow.test.tsx` 또는 완료 화면 컴포넌트 테스트(필수 정보 표시와 링크).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 14-booking-done 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T9. core: 내 예매 목록 구분 필터

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: `BookingController.mine`에 선택 파라미터 `view`(`UPCOMING`, `PAST`, `CANCELLED`)를 추가하고 `BookingQueryUseCase`·`BookingQueryPort`·`BookingQueryJooqAdapter.findMyBookings`에 조건을 전달한다. `UPCOMING`은 `PENDING`·`CONFIRMED`이면서 회차 시작이 현재 이후, `PAST`는 `CONFIRMED`이면서 회차 시작이 현재 이전·같음, `CANCELLED`는 `CANCELLED`·`EXPIRED`다. 현재 시각은 주입한 `Clock`에서 얻는다. `view`를 생략하면 기존 결과와 같다. 잘못된 값은 API 규약의 400 `ProblemDetail`로 응답한다. 커서·정렬·`performanceId` 필터와 함께 동작한다. booking 스키마 안에서만 조회한다. 스펙을 갱신하고 BFF 스키마를 생성한다. [API 규약](../../architecture/api-conventions.md)과 [연동 문서](../../architecture/integrations.md)의 설명을 고친다.
- 테스트 경계와 선례: `core/src/test/.../booking/adapter/provided/web/BookingReadApiIntegrationTests.kt`(필터별 결과, 경계 시각, 커서 이어 받기, 생략 시 기존 결과, 잘못된 값 400, 다른 회원 예매 제외), `OpenApiContractTests`.
- AC:
  - `./scripts/agent/test/run-tests.sh :core:test --tests '*BookingReadApiIntegrationTests'`가 통과한다.
  - `UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :core:test :payment:test :settlement:test :realtime:test` 후 `pnpm --dir web run api:generate`를 실행하고, `docs/api/openapi/core.json`과 `web/src/server/api/generated/core/`의 변경이 `view` 파라미터에 한정된다.
  - `./scripts/agent/test/run-tests.sh`(필터 없음)가 통과한다.

### T10. 마이페이지: 탭, 다가오는 공연, 쿠폰 지갑

- [ ] 완료
- Blocked by: T2, T9
- 변경 범위와 제약: `server/api/booking.ts`의 `getBookings`에 `view`를 추가하고 `server/aggregate/my-page.ts`가 탭 값을 받아 조회한다. 탭은 URL 검색 파라미터로 표현해 링크로 이동한다. 예정 탭은 현재 페이지에서 회차 시작이 가장 이른 예매를 D-day 카드로, 나머지를 목록으로 보여 준다. 취소 탭은 흐린 한 줄 행이다. 예매 취소는 위험 색 텍스트 버튼과 기존 확인 다이얼로그를 쓴다. 결제 정보 부분 실패 안내, 페이지 이동, 예매·결제 상태 배지를 유지한다. 넓은 화면에서 쿠폰을 오른쪽 지갑 영역의 쿠폰 카드로 표시한다.
- 테스트 경계와 선례: `server/aggregate/aggregate.test.ts`(탭별 `view` 전달, 결제 부분 실패), `features/my/booking-list.test.tsx`(탭 표시와 `aria-current`, 빈 탭의 공통 빈 상태, 취소 다이얼로그).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 15-my, 16-coupons, 17-cancel-confirm 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T11. 주최자 대시보드

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약: `app/organizer`와 `server/aggregate/organizer-dashboard.ts`에서 판매율·확정 매출·판매 좌석·잔여석 지표 4개를 한 줄에 두고, 확정 매출 아래에 최근 7일 정산 합계를 기존 정산 조회로 표시한다. 판매 표를 공연 단위로 묶어 판매율 막대를 두고, 펼치면 회차 행을 보여 준다(`details`/`summary` 또는 버튼과 `aria-expanded`). 공연 필터는 선택 즉시 반영하되 JavaScript 없이도 제출할 수 있게 한다. 정산 기간 조회, 일자별 정산 추이, 빈 상태, 모바일 카드 목록 전환을 유지한다. 판매·정산 부분 실패 표시를 유지한다.
- 테스트 경계와 선례: `server/aggregate/aggregate.test.ts` 또는 주최자 조합 테스트(공연별 묶음 합계, 정산 실패 시 최근 7일만 비움).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 30-organizer 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처를 보여 드리고 승인받는다.

### T12. 반응형·접근성 점검과 문서

- [ ] 완료
- Blocked by: T3, T4, T6, T7, T8, T10, T11
- 변경 범위와 제약: 1440·1280·1024·768·390·360px에서 바뀐 화면과 관리자·로그인 화면을 확인하고 깨진 곳만 고친다. Loading·Empty·Error·Disabled 상태와 키보드 조작을 확인한다. web E2E(`booking-flow.spec.ts`, `coupon-flow.spec.ts`, `a11y.spec.ts`)와 캡처 스펙(`web/capture/*.spec.ts`)의 선택자·문구와 시각 회귀 대상·마스크를 고친다. [UI 가이드](../../ui-guide.md)의 디자인 방향·공통 시각 규칙·레이아웃·화면별 구성을 ADR 0061에 맞게 갱신하고 [UI 로드맵](../../ui/roadmap.md)의 항목에 완료를 표시한다.
- 테스트 경계와 선례: `web/e2e/*.spec.ts`(로컬 실행은 요청 시에만, 결과는 PR CI).
- AC:
  - `./scripts/agent/docs/check-docs.sh docs/ui-guide.md docs/ui/roadmap.md docs/adr docs/architecture docs/workflow/plans/2026-12-02-web-redesign.md`가 통과한다.
  - `./scripts/agent/test/web-check.sh --build`가 통과한다.

## 최종 검증

- 시작 SHA부터 HEAD까지 `./scripts/agent/test/verify-changed.sh`를 실행한다.
- JVM 변경이 있으므로 `./scripts/agent/test/run-tests.sh`를 필터 없이 실행한다.
- `./scripts/agent/test/web-check.sh`와 `--build`를 실행한다.
- 시각 회귀 기준 이미지는 PR CI가 만든 후보로만 갱신하고, 전체 E2E 결과는 PR의 CI에서 확인한다. 로컬 E2E는 사용자가 요청한 경우에만 실행한다.
