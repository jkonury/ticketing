---
status: approved
approved_at: 2026-12-03T14:32:04+09:00
---

# 예매 흐름의 조작 피드백 모션

## 목표와 근거

[UI 로드맵](../../ui/roadmap.md)의 후속 개선이다. 지금은 좌석 선택, 공연 상세의 날짜·회차 선택, 예매 완료가 색만 바뀌거나 정적으로 표시되어 조작의 결과가 눈에 잘 띄지 않는다. [ADR 0059](../../adr/0059-concise-booking-ui.md) 결정 1은 모션을 실시간 상태 변화에만 허용하므로, 사용자 조작에 대한 피드백 모션을 허용하는 새 ADR을 먼저 합의하고 세 화면에 적용한다.

끝났을 때 관찰할 결과:

- 좌석을 고르거나 풀면 칩이 짧게 반응하고, 요약 패널과 모바일 하단 바의 좌석 수·합계가 숫자 전환으로 바뀐다. 구역을 바꾸면 좌석 그리드가 짧게 전환된다.
- 공연 상세에서 날짜·회차를 고르면 버튼 상태와 잔여 좌석 막대, 예매 버튼 문구가 전환되며 바뀐다.
- 예매 완료 화면에서 완료 표시와 티켓 카드가 한 번 나타나는 연출이 있다.
- `prefers-reduced-motion: reduce`이면 위 모션이 모두 꺼지고 화면 결과는 같다.

## 합의된 결정

| 항목 | 결정 |
|---|---|
| 모션 범위 | ADR 0063을 새로 쓰고 ADR 0059 결정 1을 일부 대체한다. 허용: 사용자 조작의 직접 결과(선택·해제, 선택에 따른 값 변화, 구역·날짜 전환)와 예매 완료의 1회 진입. 금지 유지: 스크롤 연동, 패럴랙스, 반복·자동 재생, 목록·상세 진입 장식. |
| 구현 수단 | CSS `transition`과 `@theme`의 `@keyframes`만 쓴다. 새 라이브러리(motion 등)와 View Transitions API는 쓰지 않는다. `transform`·`opacity`·색만 움직여 레이아웃을 흔들지 않는다. |
| 시간 | 조작 피드백 150~200ms, 값·구역 전환 200~300ms, 완료 진입 최대 600ms(지연 포함). |
| 감소된 모션 | 이 계획에서 추가하는 `animate-*`는 `motion-safe:` 접두사로만 쓰고, `transition-*`에는 `motion-reduce:transition-none`을 함께 둔다. |
| 숫자 전환 | 기존 `queue-swap`을 범용 `value-swap`으로 이름을 바꾸고, 값을 `key`로 다시 마운트해 재생한다. 다시 마운트하는 요소는 `aria-hidden` 시각 요소로 두어 기존 `aria-live` 알림 횟수를 바꾸지 않는다. |
| 회차 선택 표시 | 버튼 사이를 미끄러지는 표시는 만들지 않는다(위치 측정이 필요해 `useEffect`가 늘어난다). 버튼마다 색·테두리 전환으로 표현한다. |
| 검증 | task마다 `web-check.sh`, 해당 화면 캡처(320·390·1440px, axe), 전후 캡처 확인 후 다음 task. 반복은 task당 최대 3회. 시각 회귀 테스트는 `animations: 'disabled'`라 기준 이미지 변경을 예상하지 않으며, 바뀌면 PR CI 후보로만 갱신한다. |

## 범위

- 포함: ADR 0063, [ADR 목록](../../adr/README.md), ADR 0059의 일부 변경 표시, [UI 가이드](../../ui-guide.md)의 모션 규칙, [UI 로드맵](../../ui/roadmap.md). `web/src/app/globals.css`의 모션 키프레임, `features/booking/queue.tsx`(이름 변경), `seat-grid.tsx`, `seat-summary.tsx`, `features/performance/booking-panel.tsx`, `features/booking/booking-done.tsx`와 관련 테스트.
- 범위 밖: 홈 장르 탭과 목록, 결제 쿠폰 금액 전환, 마이페이지, 주최자·관리자 화면, 기존 `featured-hero.tsx`의 모션 정리, 좌석·패널의 동작과 접근성 구조 변경, 새 라이브러리.

## task

### T1. 모션 결정 기록과 공통 키프레임

- [ ] 완료
- Blocked by: 없음
- 변경 범위와 제약: [ADR 템플릿](../../templates/adr.md)으로 `docs/adr/0063-interaction-feedback-motion.md`를 쓰고 ADR 목록에 추가한다. ADR 0059에 "대체됨·일부 변경" 필드와 변경 이력 한 줄을 추가하고 결정 본문은 고치지 않는다. UI 가이드의 원칙(10행)과 모션 규칙(107행)을 위 결정으로 고친다. `globals.css`에서 `queue-swap`을 `value-swap`으로 바꾸고 `fade-in`(구역·목록 전환), `seat-pick`(선택 칩), `ticket-in`(완료 진입) 키프레임을 추가한다. `queue.tsx`의 클래스를 새 이름으로 바꾸고 대기열 동작은 바꾸지 않는다.
- 테스트 경계와 선례: 문서 검사, `booking-flow.test.tsx`의 대기열 순번 표시가 그대로 통과한다.
- AC:
  - `./scripts/agent/docs/check-docs.sh`가 통과한다.
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `grep -rnE '(^|[" ])animate-(value-swap|fade-in|seat-pick|ticket-in)' web/src --include='*.tsx'`의 결과가 없다(새 키프레임은 `motion-safe:` 접두사로만 쓴다).

### T2. 좌석 선택의 선택·합계·구역 전환 피드백

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약: `seat-grid.tsx`의 칩에 색·테두리 전환을 두고, 내 선택 칩에 `seat-pick`을 재생한다. 선점·판매로 바뀌는 칩은 색 전환을 쓰고 기존 선점 깜빡임은 유지한다. 구역을 바꾸면 그리드에 `fade-in`을 재생한다. `seat-summary.tsx`의 좌석 수·합계(데스크톱 패널, 모바일 하단 바)를 `value-swap`으로 바꾼다. roving tabindex, 방향키 이동, 구역 전환 시 선택 보존, 4석 제한, 스냅샷 전 잠금, 칩 크기, `aria-live` 문구와 알림 횟수를 보존한다.
- 테스트 경계와 선례: `seat-grid.test.tsx`(선택·해제 후 접근성 이름과 `aria-pressed`, 구역 전환 후 선택 보존, 모션 클래스가 `motion-safe:`로만 붙는지), `booking-flow.test.tsx`(합계 표시와 `aria-live` 영역의 문구가 한 번만 바뀌는지).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 캡처 스택의 `pnpm --dir web capture` 결과 12-seats에서 세 폭 모두 가로 넘침·axe 위반·콘솔 오류가 없다.
  - 전후 캡처와 선택 동작 녹화를 보여 드리고 승인받는다.

### T3. 공연 상세 예매 패널의 선택 전환

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약: `booking-panel.tsx`의 날짜·회차 버튼에 색·테두리 전환을 둔다. 날짜를 바꾸면 회차 목록에 `fade-in`을 재생하고, 잔여 좌석 막대는 폭 전환을 쓴다. 예매 버튼 문구(일시)는 선택한 회차를 `key`로 `value-swap`을 재생한다. 매진·잔여 좌석 확인 불가 표시, 날짜 선택 시 매진이 아닌 첫 회차 선택 규칙, `aria-pressed`, 포커스 표시를 보존한다.
- 테스트 경계와 선례: `performance-detail.test.tsx`(날짜 선택에 따른 회차와 버튼 문구, 매진 시 비활성이 그대로 통과, 모션 클래스가 `motion-safe:`로만 붙는지).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - 02-performance 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처와 선택 동작 녹화를 보여 드리고 승인받는다.

### T4. 예매 완료 티켓 진입 연출

- [ ] 완료
- Blocked by: T1
- 변경 범위와 제약: `booking-done.tsx`에서 완료 아이콘, 제목·안내, 티켓 카드, 이동 버튼에 `ticket-in`을 순서대로(지연 포함 최대 600ms) 한 번 재생한다. 제목의 초기 포커스, 티켓 내용과 구조, 링크는 바꾸지 않는다. 작업 끝에 UI 로드맵의 후속 개선에 이 묶음을 추가하고 체크한다.
- 테스트 경계와 선례: `booking-done.test.tsx`(내용·링크·제목 포커스가 그대로 통과, 모션 클래스가 `motion-safe:`로만 붙는지).
- AC:
  - `./scripts/agent/test/web-check.sh`가 통과한다.
  - `./scripts/agent/docs/check-docs.sh`가 통과한다.
  - 14-booking-done 캡처의 세 폭에서 가로 넘침·axe 위반이 없다.
  - 전후 캡처와 진입 녹화를 보여 드리고 승인받는다.

## 최종 검증

```bash
./scripts/agent/test/verify-changed.sh <시작 SHA>..HEAD
./scripts/agent/test/web-check.sh
```

전체 E2E와 시각 회귀 결과는 PR의 CI에서 확인한다. 로컬 E2E는 실행하지 않는다.
