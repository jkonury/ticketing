# 인증·BFF·외부 연동 (§7, §8, §10)

> [← 아키텍처 개요](../architecture.md) · 범위: §7 인증·인가, §8 BFF, §10 외부 연동(fake-pg 계약)
> 함께 보기: [flows.md](./flows.md), [redis.md](./redis.md)

## 7. 인증·인가

- `member` 모듈이 JWT(access/refresh)를 직접 발급한다.
- **BFF가 토큰을 보관·갱신**한다. 브라우저에는 httpOnly 쿠키 세션만 내려가고 토큰은 노출되지 않는다.
- 로그아웃 시 BFF는 공개·멱등 `POST /api/v1/auth/tokens/revoke`를 호출해 refresh 토큰을 폐기한 뒤 세션을 지운다. 호출이 실패해도 BFF 세션은 삭제한다 ([ADR 0022](../adr/0022-bff-session-and-aggregation-apis.md)).
- 구현 세부 (M1-1):
  - access JWT는 HS256(대칭키, `TICKETING_JWT_SECRET` 환경 변수), 수명 15분, `sub`=회원 ID, `role` 클레임. 비대칭키(JWKS)는 MSA 전환 시 재검토한다.
  - refresh 토큰은 불투명 난수(수명 14일)이고 SHA-256 해시만 `member.refresh_token`에 저장한다. 갱신할 때마다 이전 토큰을 폐기(로테이션)하며, 폐기된 토큰이 재사용되면 그 회원의 모든 refresh 토큰을 폐기한다.
  - 비밀번호는 BCrypt. 가입 시 USER·ORGANIZER 중 역할을 고를 수 있다(주최자 승인 절차는 두지 않는다). ADMIN으로는 가입할 수 없다.
- Gateway는 `Authorization: Bearer`가 있으면 모든 경로에서 같은 HS256 비밀로 JWT 서명을 검증하고, 실패 시 401 `UNAUTHORIZED`로 응답한다. 클라이언트가 보낸 `X-Member-Id`는 지우며 realtime 경로에만 검증된 회원 ID를 전달한다. 코어도 JWT를 자체 검증한다 ([ADR 0020](../adr/0020-gateway-verification-contracts.md)).
- `POST /api/v1/sse-tickets`는 JWT 인증된 요청에서 코어 `member`가 티켓을 발급한다. 티켓은 Redis `sse:ticket:<ticket>`에 회원 ID로 저장하고 TTL은 30초이며, Gateway가 한 번 소비한다 ([ADR 0020](../adr/0020-gateway-verification-contracts.md)).
- 역할: **일반 사용자**(예매), **주최자**(공연·회차 등록, 정산 조회), **관리자**(ADMIN, 역할 변경, 쿠폰 관리, 회원 이용 정지, 공연 판매 중지, 예매·결제·감사 로그 조회). 역할 기반 인가를 적용한다.
- ADMIN은 가입으로 만들 수 없고 `.env`의 부트스트랩 이메일 회원을 기동 시 승격한다(멱등). 이후 관리자가 역할 변경 API로 승격·강등하며 마지막 활성 관리자는 강등할 수 없다. `/admin`의 서버 가드와 core·payment·settlement의 관리자 API에서 각각 관리자 권한을 검사한다. 역할이 바뀌면 그 회원의 refresh 토큰을 모두 폐기해 새 역할이 갱신 시점에 반영되게 한다(ADR 0034).
- SSE는 BFF를 거치지 않는다. BFF가 발급한 **단기 SSE 티켓**으로 브라우저가 Gateway에 직접 연결한다. (Node 프로세스가 장기 연결을 붙드는 것을 피하기 위함)
- 비회원 요청의 한도는 Gateway의 TCP 연결 주소를 기본으로 한다. nginx가 덮어쓴 주소와 서버 전용 증명을 Gateway가 검증하면 클라이언트 주소별로 집계한다. BFF를 경유할 때는 BFF도 증명과 주소를 검증하고 새 헤더를 구성한다. [ADR 0046](../adr/0046-attested-client-ip.md)

## 8. BFF (Next.js)

- 일반 API 요청은 전부 BFF를 거친다.
- BFF는 core·payment·settlement·realtime의 OpenAPI 스펙에서 생성한 Zod 스키마로 HTTP 요청 본문과 JSON 응답을 검증한다. 각 앱은 로컬 프로필과 통합 테스트에서만 스펙을 제공한다. SSE 본문은 이벤트 카탈로그를 따른다. [ADR 0047](../adr/0047-openapi-codegen-for-bff-boundary.md)
- 세션은 Redis `bff:session:<sessionId>`에 회원 ID, 이름, 역할, access·refresh 토큰과 access 만료 시각을 저장하며 TTL은 14일이다. 쿠키 `ticketing_session`에는 불투명 세션 ID만 담고 `HttpOnly`, `SameSite=Lax`, `Path=/`, 14일 만료를 설정한다. `SESSION_COOKIE_SECURE` 환경 변수로 `Secure`를 켜며 로컬 HTTP에서는 끈다.
- access 토큰은 만료 30초 전 또는 하위 API가 401을 반환하면 갱신한다. 세션당 한 번만 갱신하도록 프로세스 안 single-flight와 Redis 락을 사용하며, 갱신 실패 시 세션을 파기하고 로그인으로 보낸다.
- 상태를 바꾸는 Route Handler는 `Origin`(없으면 `Referer`)이 web origin과 같은지 검사한다. Server Action도 Next 내장 검사에 더해 같은 검사를 적용한다.
- 조합(Aggregation) 화면
  - 공연 상세: 공연 정보는 핵심 데이터, 회차별 잔여 좌석과 내 예매 여부는 부가 데이터다.
  - 마이페이지: 예매 목록은 핵심 데이터, 결제 상태는 부가 데이터다.
  - 관리자 예매 상세는 core의 `GET /api/v1/admin/bookings/{id}`를 읽은 뒤, Gateway가 payment 앱으로 보내는 `GET /api/v1/admin/payments?bookingId=`를 호출한다. 결제 조회가 실패해도 예매 정보는 렌더링한다.
  - 관리자 대시보드는 core의 공연·회원 요약, 오늘 생성된 예매 요약과 최근 감사 로그 5건, settlement의 전일 정산 합계를 병렬로 조회한다. 날짜는 Asia/Seoul 기준이다. 조회 실패는 해당 카드에 표시한다. 세션 만료는 로그인으로, 백엔드 403은 페이지 오류 처리로 이어진다.
  - 관리자 판매 통계(`/admin/sales`)는 settlement의 일별·회차별 통계와 공연 순위를 병렬로 조회한다. 순위와 선택한 공연의 제목을 core 관리자 공연 목록의 `ids` 필터로 한 번에 조회한다. 제목 조회가 실패하면 공연 ID를 표시하고, 통계 조회가 실패하면 해당 섹션에 안내를 표시한다. 세션 만료는 로그인 처리로 이어진다.
  - 주최자 대시보드는 판매 현황을 core에서, `GET /api/v1/settlements` 결과를 Gateway를 통해 정산 앱에서 읽는다. 두 요청이 모두 실패하면 오류 화면을 표시한다.
- 공연 상세·마이페이지·주최자 판매 현황 조합에 사용하는 API는 `GET /api/v1/schedules/availability?scheduleIds=...`, 확장된 `GET /api/v1/bookings/me?performanceId=...&view=...`, `GET /api/v1/payments/me?bookingIds=...`, `GET /api/v1/organizer/sales`다. `payments/me`는 Gateway가 payment 앱으로 보내고 나머지는 코어가 처리한다. 각 API는 소유 모듈(앱)의 스키마만 조회한다.
- 세션·갱신·조합 API 결정은 [ADR 0022](../adr/0022-bff-session-and-aggregation-apis.md)를 따른다.
- 예매 화면은 공개 `GET /api/v1/schedules/{id}`에서 공연 ID·제목과 회차 시각을 조회한다 ([ADR 0023](../adr/0023-schedule-detail-api.md)).
- 주최자 화면은 최소한으로 만들고, 초기 공연 데이터는 시드 스크립트로 넣는다.

### BFF Route Handler

브라우저가 호출하는 Route Handler는 `web/src/app/api/` 아래에 둔다.

| 경로 | 메서드 | 역할 |
|---|---|---|
| `/api/bookings` | POST | 좌석 예매 생성 |
| `/api/bookings/[id]` | GET | 예매 상태 조회 |
| `/api/bookings/[id]/cancel` | POST | 예매 취소 |
| `/api/bookings/[id]/payments` | POST | 결제 요청 |
| `/api/queues/[scheduleId]/entries` | POST | 대기열 진입 |
| `/api/queues/[scheduleId]/entries/me` | GET | 내 대기열 상태 조회 |
| `/api/streams/tickets` | POST | SSE 연결용 단기 티켓 발급 |

예매 생성 응답은 `expiresAt`과 BFF 응답 생성 시각 `serverTime`을 함께 제공한다. 브라우저는 수신 후 단조 시계로 경과 시간을 계산한다. 응답 전송 지연과 서버 간 시계 차이는 남을 수 있으며 최종 만료 판정은 코어가 한다.

SSE 티켓 발급은 408·429·5xx와 네트워크 오류를 자동 재시도하고 나머지 4xx는 종료한다. 세션 만료는 로그인으로 이동하며 그 밖의 종료는 화면에서 다시 연결할 수 있다. 좌석 화면은 재연결 시 새 스냅샷을 받아 최신 상태를 확인할 때까지 선택과 제출을 막는다.

## 10. 외부 연동

- 결제: **가짜 PG 서버**를 직접 만든다. 지연, 타임아웃, 실패, 중복 웹훅을 설정으로 재현한다. payment 앱이 출력 포트로 추상화하여 추후 실제 PG 어댑터를 추가할 수 있게 한다.
- 알림: 로그 출력으로 시작.

### fake-pg 연동 계약

- 결제: `POST /v1/payments`, `Idempotency-Key`, 본문 `{orderId: string, amount: 정수 원 단위}`. 환불: `POST /v1/payments/{transactionId}/refund`, `Idempotency-Key`. 유효한 접수 응답은 202다.
- 거래 조회: `GET /v1/transactions?date=YYYY-MM-DD`의 요청 날짜는 Asia/Seoul 기준이다.
- 웹훅: payment 앱(기본 `http://localhost:18085`)의 `POST /api/v1/payments/webhooks/fake-pg`를 fake-pg가 직접 호출해 승인·실패·환불 완료를 전송한다(`FAKE_PG_WEBHOOK_URL`). Gateway는 `/api/v1/payments/webhooks` 하위 경로를 어떤 인증 상태에서도 404로 막는다. eventId로 중복 제거하고 transactionId와 orderId·금액의 일치를 검증한다. 동일 거래의 같은 결과는 다른 eventId여도 다시 발행하지 않는다.
- 서명: `X-FakePg-Timestamp`(epoch 초), `X-FakePg-Signature`(hex HMAC-SHA256, 입력은 timestamp·점·원문 바이트). payment 앱과 PG가 환경 변수 `FAKE_PG_WEBHOOK_SECRET`을 공유한다. 원문으로 검증한 뒤 파싱하며 시각 허용 오차 기본값은 5분이다.
- 어댑터 기본 주소는 `http://localhost:18090`, 연결·읽기 타임아웃은 각각 3초다. 유효한 202는 Accepted, 4xx는 Rejected, 타임아웃·연결 실패·5xx·잘못된 접수 응답은 Unknown으로 분류한다. 재처리는 [6.4절](./flows.md#64-결제-이벤트-기반) 정책을 따른다.
- SUCCESS·FAIL·TIMEOUT·DELAYED·DUPLICATE_WEBHOOK 시나리오는 PG 설정으로 제어한다. TIMEOUT은 HTTP 응답만 늦어도 승인이 진행될 수 있다. fake-pg 자체의 메모리 거래 저장소는 재시작하면 초기화된다.

#### 승인 보류 테스트 제어

시나리오를 지정할 수 없는 호출자(payment 앱) 뒤에서 승인 또는 실패 웹훅이 도착하는 시점을 정하는 주문 단위 테스트 API다.

- 제어 API(`/v1/test/approval-holds`)는 `fake-pg.test-controls.enabled=true`일 때만 등록되며 기본은 `false`다. `scripts/e2e/run.sh`만 이 속성을 켠다(dev·부하 실행에서는 경로가 404다).
- `POST /v1/test/approval-holds/{orderId}`: 결제 요청 전에 등록한다. 새 등록은 201, 이미 등록·보류 중이면 현재 상태를 200으로 돌려주고, 등록이 1,000개에 이르면 429다. 등록하면 그 주문의 첫 승인(SUCCESS)이 보류된다.
- `GET /v1/test/approval-holds/{orderId}`: `WAITING`(등록만)·`HELD`(거래 보류됨)를 알려준다. 등록이 없으면 404다.
- `POST /v1/test/approval-holds/{orderId}/release`: 보류된 거래의 승인과 웹훅을 즉시 한 번 보낸다(202). 보류된 거래가 없으면 409다.
- `POST /v1/test/approval-holds/{orderId}/fail`은 보류된 거래를 `FAILED`로 끝내고 일반 실패 시나리오와 같은 `PAYMENT_FAILED` 웹훅을 발송한다(202). 보류된 거래가 없으면 409다.
- 승인과 실패는 같은 락으로 보류 거래를 획득하므로 한 거래에는 한 동작만 적용된다. 두 동작 모두 보류 등록을 제거한다. 같은 주문을 보류 중 재등록하거나 다른 멱등 키로 결제해도 기존 보류는 유지된다.
