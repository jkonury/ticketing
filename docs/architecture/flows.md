# 6. 핵심 흐름

> [← 아키텍처 개요](../architecture.md) · 범위: §6 핵심 흐름(대기열, 좌석 선점, 예매 시퀀스, 상태 전이, 결제)
> 함께 보기: [redis.md](./redis.md), [erd.md](./erd.md)

## 6.1 대기열과 입장

플랫폼 관리자가 회차마다 지정한 대기열 적용 기간은 시작을 포함하고 종료를 제외한다(`[startsAt, endsAt)`). 기간은 realtime이 Redis에 저장한다. [ADR 0058](../adr/0058-schedule-queue-window.md)

1. 예매 페이지가 열리면 realtime에 대기열 등록을 요청한다. 정책이 없거나 기간 밖에 진입한 신규 사용자는 `NOT_REQUIRED`를 받고 좌석 선택으로 이동한다.
2. 대기 중이면 realtime이 순번을 SSE로 보낸다. 차례가 되면 짧은 수명의 입장 토큰을 발급한다.
3. 기간이 끝나거나 해제돼도 기존 대기자는 순서대로 입장한다.
4. 입장 토큰과 적용 기간은 Gateway가 확인한다. 코어는 대기열을 모른다.

Gateway 규칙은 [ADR 0020](../adr/0020-gateway-verification-contracts.md)을 따른다.

- `/api/v1/queues/**`, `/api/v1/admin/queues/**`, `/api/v1/streams/**`는 각각 `realtime-queues`, `realtime-admin-queues`, `realtime-streams` 라우트로 realtime에 전달한다. 두 대기열 라우트는 JWT가 필요하며 검증한 회원 ID와 역할을 `X-Member-Id`, `X-Member-Role`로 전달한다.
- `POST /api/v1/bookings`와 `POST /api/v1/coupons/*/claims`는 각각 `core-bookings-create`와 `core-coupon-claims` 라우트를 사용한다. 두 경로에 로그인이 필요하며 쿠폰 받기에는 입장 토큰을 요구하지 않는다. 전용 앱 라우트에 해당하지 않는 나머지 `/api/v1/**`는 `core-api`로 전달한다. [전체 라우팅](./api-conventions.md#gateway-라우팅)
- 토큰 없는 예매 생성 요청은 본문의 회차로 적용 기간을 읽는다. 기간 안이면 403 `ADMISSION_TOKEN_REQUIRED`를 반환하고, 정책이 없거나 기간 밖이면 본문을 코어에 전달한다.
- 토큰을 보낸 예매 생성 요청은 기간과 관계없이 검증된 회원과 본문의 회차를 토큰 기록과 대조한다. 무효·만료·불일치면 403 `ADMISSION_TOKEN_INVALID`를 반환한다. 예매 화면은 두 403 코드에서 대기열 등록으로 돌아간다.
- 적용 기간 또는 토큰의 Redis 조회가 실패하면 503 `QUEUE_POLICY_UNAVAILABLE`를 반환한다.
- 예매 생성 본문의 크기 상한은 `ticketing.gateway.booking-body-max-bytes`로 설정하며 기본값은 16KB다. 상한 초과나 잘못된 본문은 400 `INVALID_REQUEST_BODY`로 응답한다.
- SSE 티켓은 `/api/v1/streams/**`에서 `?ticket=`으로 받아 한 번 소비한다. 검증 실패 시 401 `SSE_TICKET_INVALID`로 응답한다.
- 스트림 CORS는 `/api/v1/streams/**`에만 설정된 web origin(기본 `http://localhost:13000`)과 GET을 허용하며 자격 증명은 허용하지 않는다.
- rate limit은 `core-api`, `realtime-queues`, `realtime-admin-queues`에 `default`(초당 보충 20, 버스트 40), 예매 생성에 `booking-create`(2, 5), 쿠폰 받기에 `coupon-claim`(1, 3. coupon-drop 측정에서 회원당 1회라 429를 검증하지 못한 임시값을 확정), 스트림에 `streams`(5, 10) 설정을 적용한다. 키는 검증된 회원의 `member:<id>` 또는 비회원의 `ip:<주소>`이며, 비회원 IP는 증명된 ingress가 전달한 단일 IP를 쓰고 검증할 수 없으면 실제 TCP 연결 주소를 쓴다([ADR 0046](../adr/0046-attested-client-ip.md)). 한도는 대기열 적용 기간 판정과 입장 토큰·SSE 티켓 검증보다 먼저 적용한다(SSE는 티켓 조회 후 회원 키로 한도를 걸고, 통과하면 티켓을 소비하므로 429에서는 티켓이 남는다). 초과 시 429 `RATE_LIMITED`와 `X-RateLimit-*` 헤더를 반환한다. 한도 조회의 Redis 오류 시 Spring Cloud Gateway `RedisRateLimiter`가 다음 필터로 넘긴다.
- 다운스트림 연결 풀은 elastic(무제한)이고, core 호스트에만 상한(`GATEWAY_CORE_POOL_MAX_CONNECTIONS`, 기본 100)을 둔다. realtime SSE는 장시간 연결이라 상한을 걸지 않는다. 상한은 core Tomcat accept 큐 넘침을 막기 위한 것으로, 초과 요청은 Gateway 안에서 대기하며(대기 수 무제한) `GATEWAY_CORE_POOL_ACQUIRE_TIMEOUT_MS`(기본 45000) 안에 연결을 얻지 못하면 실패한다.

realtime 규칙 ([ADR 0021](../adr/0021-realtime-queue-and-sse-contracts.md)):

- 대기열 API는 `POST /api/v1/queues/{scheduleId}/entries`(등록), `GET /api/v1/queues/{scheduleId}/entries/me`(상태 조회), `DELETE /api/v1/queues/{scheduleId}/entries/me`(이탈)다. 등록 상태는 `WAITING`, `ADMITTED`, `NOT_REQUIRED`다. 상태 조회는 기존 항목만 반환한다.
- 대기열 응답은 `status`와 상태별 `position`(`WAITING`), `admissionToken`·`expiresAt`(`ADMITTED`)를 담는다. `NOT_REQUIRED`는 순번과 토큰을 부여하지 않으며 대기열에 회원을 추가하지 않는다.
- 관리 API는 `/api/v1/admin/queues/{scheduleId}/window`에서 `GET`(조회), `PUT`(설정·교체), `DELETE`(해제)를 받는다. realtime은 전달받은 역할이 `ADMIN`인지 확인한다. 기간이 없으면 `GET`은 404 `QUEUE_WINDOW_NOT_FOUND`를 반환하고, `DELETE`는 204를 반환한다.
- 설정 접두사는 `ticketing.realtime.queue.*`이며 기본값은 `admission-interval=PT1S`, `admission-batch-size=50`, `admission-token-ttl=PT10M`, `presence-grace=PT30S`, `position-poll-interval=PT1S`, `heartbeat-interval=PT15S`, `seat-stream-buffer=1024`다. `admission-enabled`는 기본 활성화다.
- 입장 스케줄러는 기본 1초 주기로 회차별 최대 50명을 입장시키며, 입장 토큰 TTL 기본값은 10분이다.
- SSE heartbeat와 대기 상태 조회는 마지막 신호를 기록한다. 기본 30초 유예를 넘긴 대기자는 입장 직전에 제거한다.
- 순번 SSE 경로는 `GET /api/v1/streams/queues/{scheduleId}`이며 `position`(본문 `position`), `admitted`(본문 `admissionToken`, `expiresAt`), `removed` 이벤트를 보낸다. 좌석 SSE 경로는 `GET /api/v1/streams/schedules/{scheduleId}/seats`이며 `snapshot`(본문 `seats`), `seat`(본문 `seatIds`, `status`, `holdExpiresAt`, `at`) 이벤트를 보낸다. 두 스트림 모두 15초마다 heartbeat 주석을 보낸다.
- 좌석 SSE의 `Last-Event-ID`가 Stream에 남아 있으면 이후 변경을 재생하고, 형식이 잘못됐거나 Stream에서 잘려 나간 ID면 스냅샷부터 보낸다. 헤더가 없으면 `lastEventId` 쿼리를 쓴다(브라우저 재연결용, [ADR 0022](../adr/0022-bff-session-and-aggregation-apis.md)).
- 인증된 회원 ID가 없거나 숫자가 아니면 401 `UNAUTHORIZED`, 코어가 만든 회차 좌석 스냅샷 키가 없으면 404 `SCHEDULE_NOT_FOUND`, 회원의 대기열 항목이 없으면 404 `QUEUE_ENTRY_NOT_FOUND`로 응답한다.
- 좌석 SSE 연결별 버퍼는 `seat-stream-buffer`(기본 1024)로 제한한다. 버퍼 상한을 넘으면 그 연결만 정상 종료하고 `seat.stream.overflow` 카운터를 올리며, 클라이언트는 재접속한다(`Last-Event-ID` 재생 또는 스냅샷 재수신).
- 좌석 SSE는 인스턴스마다 회차별 공유 리더가 비블로킹 `XREAD`를 주기적으로 실행한다. 파싱할 수 없는 레코드는 경고 로그와 `seat.events.invalid` 카운터를 남기고 건너뛴다.

코어가 Gateway를 우회해 직접 노출되지 않도록 하는 네트워크 구성은 M6(k8s)에서 적용한다 ([ADR 0008](../adr/0008-queue-in-realtime-app.md)).

## 6.2 좌석 선점

- 1회 예매 최대 **4매**
- 선점 유지 시간(TTL) **5분**
- 회차 시작 시각부터 신규 예매와 최초 결제 요청을 거절한다. 기존 멱등 재호출은 시작 이후에도 기존 결과를 돌려준다.
- 여러 좌석은 Lua 스크립트로 **전부 성공하거나 전부 실패**
- 최종 확정은 결제 성공 시 DB 기록. `booking.sold_seat`의 `(회차, 좌석)` **유니크 제약**이 마지막 방어선
- API 흐름: `POST /api/v1/bookings`가 Redis 선점과 `PENDING` 생성을 하고, `POST /api/v1/bookings/{id}/payments`가 결제 요청 이벤트를 발행한다.
- 선점·해제·확정 시 좌석 상태 변경을 Redis Streams로 발행하고 스냅샷을 갱신한다.

## 6.2.1 예매 흐름 시퀀스 (대기열 제외)

```mermaid
sequenceDiagram
    actor U as 사용자
    participant B as booking
    participant R as Redis
    participant P as payment (앱)
    participant PG as fake-pg

    U->>B: POST /api/v1/bookings
    B->>R: 좌석 선점 (Lua, TTL 5분)
    B->>B: PENDING 예매 저장
    B-->>U: 201 (같은 멱등 키 재요청은 200)

    U->>B: POST /api/v1/bookings/{id}/payments
    alt 공연 취소가 반영된 결제 대기 예매
        B-->>U: 409 PERFORMANCE_CANCELLED
    else 이미 만료
        B->>B: EXPIRED 전환
        B-->>U: 409 BOOKING_EXPIRED
    else 이미 요청함
        B-->>U: 202 (이벤트 재발행 없음)
    else 정상
        B-->>U: 202
        B-)P: PaymentRequested
        P->>PG: POST /v1/payments (Idempotency-Key)
        PG-->>P: 202 접수
    end

    PG-)P: 웹훅 (서명, eventId)
    alt 웹훅 중복 (같은 eventId)
        P->>P: webhook_event 중복이라 무시
    else 결제 실패
        P-)B: PaymentFailed
        B->>B: CANCELLED(PAYMENT_FAILED)
        B->>R: 좌석 반환 (커밋 후)
    else 결제 성공
        P-)B: PaymentSucceeded
        alt 만료 후 성공
            B->>B: EXPIRED 전환
            B-)P: RefundRequested
            P->>PG: 환불 요청 (자동 환불)
            B->>R: 좌석 반환 (커밋 후)
        else 확정 가능한 결제에서 공연 취소 감지
            B->>B: CANCELLED(PERFORMANCE_CANCELLED)
            B-)P: RefundRequested
            P->>PG: 환불 요청
            B->>R: 좌석 반환 (커밋 후)
        else 확정 시 유니크 위반
            B->>B: sold_seat 충돌 → CANCELLED(SEAT_ALREADY_SOLD)
            B-)P: RefundRequested
            P->>PG: 환불 요청
            B->>R: 좌석 반환 (커밋 후)
        else 정상 확정
            B->>B: sold_seat 삽입, CONFIRMED
            B->>R: SOLD 표시 (커밋 후)
        end
    end
```

- 금액 불일치(`AMOUNT_MISMATCH`)도 환불 경로이며 위 유니크 위반과 같은 모양이다.
- `PaymentRequested`, `PaymentSucceeded` 같은 화살표(`-)`)는 비동기 이벤트다. 결제 계약 5종은 core와 payment 앱 사이를 Kafka로 전달한다. 웹훅(`PG-)P`)은 fake-pg가 payment 앱을 직접 호출하며 Gateway를 거치지 않는다.

## 6.3 예매 상태 전이

```
PENDING ──결제 성공──▶ CONFIRMED ──예매·공연 취소──▶ CANCELLED + 환불 요청
   │
   ├──시간 초과──▶ EXPIRED
   ├──예매·공연 취소──▶ CANCELLED(USER_REQUESTED / ADMIN_CANCELLED / PERFORMANCE_CANCELLED)
   ├──결제 실패──▶ CANCELLED(PAYMENT_FAILED)
   ├──결제 금액 불일치──▶ CANCELLED(AMOUNT_MISMATCH) + 환불 요청
   ├──확정 시 이미 판매된 좌석──▶ CANCELLED(SEAT_ALREADY_SOLD) + 환불 요청
   └──확정 시 취소된 공연──▶ CANCELLED(PERFORMANCE_CANCELLED) + 환불 요청
```

- **만료는 지연 판정**: 예매는 `expiresAt = 생성 시각 + 5분`을 갖는다. 결제 요청이나 결제 결과가 도착했을 때 `Clock`과 비교해 `EXPIRED`로 전환한다. 일괄 정리는 M2 Batch가 한다.
- **결제 실패**: `PENDING → CANCELLED`(사유 `PAYMENT_FAILED`)로 바꾸고 좌석을 반환한다. 재결제는 없다.
- **예매 취소**: 사용자 요청은 `USER_REQUESTED`, 관리자 강제 취소는 `ADMIN_CANCELLED`, 공연 취소 Saga는 `PERFORMANCE_CANCELLED`로 바꾼다. 결제 대기 예매는 쿠폰 복원을 요청하고 커밋 후 좌석 선점을 풀며, 확정 예매는 판매 좌석을 삭제하고 비동기 환불을 요청한다. 확정 예매에 사용한 쿠폰은 소멸한다. 관리자 강제 취소는 관리자가 입력한 사유를 내부 `BookingForceCancelled`로 전달해 감사 로그에 기록한다.
- **결제 금액 불일치**는 PG 승인 금액과 쿠폰 할인을 반영한 `payableAmount`를 `compareTo`로 비교해 판단한다. 불일치하면 `PENDING → CANCELLED`(`AMOUNT_MISMATCH`)로 바꾸고 `RefundRequested`(사유 `AMOUNT_MISMATCH`)와 `BookingCancelled`(`refundRequired=true`)를 발행하며 커밋 후 선점을 해제한다. `sold_seat`는 넣지 않는다. 만료 판정이 먼저라서 만료됐으면 `EXPIRED` 환불 경로로 처리한다.
- **결제 재호출**(`POST /api/v1/bookings/{id}/payments`)에서 접수 이력이 있는 `PENDING`·`CONFIRMED` 예매는 만료 시각이나 회차 시작 시각이 지나도 현재 상태를 `202`로 반환한다. 공연 취소가 반영된 회차의 `PENDING` 예매는 `409 PERFORMANCE_CANCELLED`로 거부한다. 재호출에서 이벤트 재발행은 없다. 최초 요청은 예매 만료와 회차 시작을 검사한다. `CANCELLED`와 접수 이력이 없는 `CONFIRMED`는 `409 INVALID_BOOKING_STATE`, `EXPIRED`는 `409 BOOKING_EXPIRED`를 반환한다. [ADR 0044](../adr/0044-sales-close-and-payment-retry.md), [ADR 0054](../adr/0054-admin-force-cancel-and-performance-cancel.md)
- **동시 수정 충돌**: HTTP 요청 경로에서 `Booking`의 낙관적 락(`@Version`) 충돌이 나면 `ApiExceptionHandler`가 `409 CONCURRENT_MODIFICATION`으로 변환하며 클라이언트가 다시 시도한다. 이벤트 리스너 경로는 예외를 그대로 던져 이벤트 발행 레지스트리가 재시도한다.
- 같은 결제 결과 이벤트가 다시 와도 상태는 다시 바뀌지 않는다(멱등).

### 공연 취소 Saga

1. catalog가 공연을 `CANCELLED`로 저장하고 같은 트랜잭션에서 `PerformanceCancelled`를 발행한다. 공개 조회에서는 즉시 제외되며 판매 재개는 거부된다.
2. booking 리스너가 공연·회차 사본에 취소 상태를 먼저 커밋한다. 신규 예매 저장, 결제 요청, 좌석 확정은 트랜잭션에서 회차 사본의 공유 잠금(`FOR SHARE`)을 사용한다. 사본 갱신 전에 커밋한 예매는 Saga가 찾고, 갱신 뒤에는 취소 상태를 읽어 신규 예매·결제를 거부한다. 판매 중지 상태에서는 기존 예매의 결제와 확정이 계속 가능하다.
3. 리스너는 트랜잭션 없이 실행되며, 해당 공연의 `PENDING`·`CONFIRMED` 예매를 예매 ID 순서로 조회해 청크마다 별도 트랜잭션에서 공용 경로로 취소한다. `ticketing.booking.performance-cancellation.chunk-size`의 기본값은 100이다. 실패한 청크를 롤백하고 이벤트를 미완료로 남긴다. 재발행하면 아직 취소되지 않은 예매부터 다시 조회한다.

[Spring Modulith 2.1.1의 `ApplicationModuleListener.propagation`](https://docs.spring.io/spring-modulith/docs/2.1.1/api/org/springframework/modulith/events/ApplicationModuleListener.html#propagation())은 `Transactional.propagation`의 별칭이다. 공연 취소 리스너는 기본값 `REQUIRES_NEW`를 `NOT_SUPPORTED`로 재정의하므로 사본 반영과 각 청크가 리스너의 외부 트랜잭션 없이 차례로 커넥션을 사용한다.
4. audit는 같은 공연 취소 이벤트를 구독해 관리자와 사유를 기록한다. 운영자는 [런북의 예매 현황 확인 절차](../runbook.md#11-관리자-기능-운영)로 남은 예매를 확인할 수 있다.

## 6.4 결제 (이벤트 기반)

1. `booking`(core)이 결제 요청 이벤트 발행(Kafka로 외부화)
2. payment 앱이 이벤트를 받아 가짜 PG에 결제 요청 (멱등 키 포함)
3. 가짜 PG가 payment 앱의 웹훅 엔드포인트를 직접 호출해 결과 통지 (지연, 실패, 중복 가능)
4. payment 앱이 멱등 키로 중복을 걸러내고 결과 이벤트 발행(Kafka)
5. `booking`이 이벤트를 받아 `CONFIRMED` 또는 실패 처리(`CANCELLED`, 사유 `PAYMENT_FAILED`, 좌석 반환)

다음 경우에는 PG 승인이 도착해도 `booking`이 `RefundRequested`를 발행해 자동 환불한다.

- 만료 시각이 지났거나 이미 `EXPIRED`인 예매는 `EXPIRED` 상태와 사유 `BOOKING_EXPIRED`로 처리한다.
- 이미 취소된 예매는 `CANCELLED`를 유지하고 환불 요청 사유로 `BOOKING_CANCELLED`를 사용한다.
- 만료되지 않은 `PENDING` 예매의 승인 금액이 결제 예정 금액과 다르면 `CANCELLED`와 사유 `AMOUNT_MISMATCH`로 처리한다.
- 주문이 확정 가능한 시점에 공연 취소가 사본에 반영돼 있으면 `sold_seat` 삽입 전에 `CANCELLED`로 바꾼다. `PERFORMANCE_CANCELLED`로 환불과 쿠폰 복원을 요청하고, 커밋 후 좌석 선점을 푼다.
- 확정 중 `booking.sold_seat` 유니크 제약에 걸리면 `CANCELLED`와 사유 `SEAT_ALREADY_SOLD`로 처리한다.

**결제 결과 처리의 트랜잭션 구조**
- 결과 이벤트는 `@KafkaListener`로 받고, DB 작업은 유스케이스의 트랜잭션 하나에 참여한다. 내부에서 `REQUIRES_NEW`를 또 열지 않는다. 동시에 도는 처리가 커넥션을 두 개씩 잡으면 풀 고갈과 교착이 생기기 때문이다.
- 확정 순서는 확정 가능 여부 판정 → `sold_seat` 삽입(`ON CONFLICT DO NOTHING`) → 전부 들어가면 `CONFIRMED`, 일부라도 충돌하면 같은 트랜잭션에서 이 예매의 `sold_seat`를 지우고 `SEAT_ALREADY_SOLD`로 취소한다. 충돌해도 트랜잭션이 깨지지 않아 롤백 후 재시도가 필요 없다.
- Redis 반영(SOLD 표시, 선점 해제)은 트랜잭션 `afterCommit`에서 한다. 롤백되면 Redis를 건드리지 않는다. 선점 해제는 이미 SOLD인 좌석의 스냅샷을 `AVAILABLE`로 되돌리지 않는다(선점 키가 유실돼 두 예매가 같은 좌석을 선점한 뒤 확정에 진 쪽의 해제가 이긴 쪽의 SOLD를 덮어쓰는 것을 막는다).
- **커밋 후 Redis 반영이 실패하면** 경고 로그만 남긴다. 선점 키는 TTL로 정리되고 스냅샷 보정은 M2 Batch가 한다. 중복 판매는 DB 유니크 제약이 막는다.
- 낙관적 락 충돌은 삼키지 않고 던져 컨슈머 오류 처리(재시도 후 DLT)가 다시 시도하게 한다.

이 구조는 MSA 전환 시 Saga로 그대로 이어진다.

**payment 앱 구현 세부** (payment는 별도 앱이며 위 booking 결제 결과 처리와 DB가 다르다. 두 쪽의 일관성은 이벤트와 멱등으로 맞춘다)

- PG를 호출하는 결제·환불 처리는 `@KafkaListener`가 받아 트랜잭션 밖에서 PG를 호출한다. 준비 저장 → 트랜잭션 밖 PG 호출 → 최신 행 재조회·결과 반영으로 나눈다. 위의 booking 결제 결과 리스너 트랜잭션 구조와는 역할이 다르다.
- 결제 상태는 `REQUESTED`, `SUCCEEDED`, `FAILED`, `REFUND_REQUESTED`, `REFUNDED`다. 결제의 미확정 결과(타임아웃·연결 실패·5xx)는 REQUESTED를 유지하고 예외를 전파해 컨슈머 재시도·DLT에 맡긴다. 확정적 거절만 PaymentFailed로 처리한다.
- 환불 거절·미확정은 REFUND_REQUESTED를 유지하고 예외를 전파한다. 해당 상태에서도 동일한 `refund-{orderId}` 키로 PG에 다시 요청한다. REFUNDED면 종료한다.
- 같은 이벤트를 다시 받으면(재전달, DLT 재처리) 같은 키와 본문으로 재처리한다. 주기적 스케줄러는 두지 않는다. 웹훅과 결제 대사는 별도 복구 경로다.
- 웹훅 중복 기록·결제 상태 저장·결과 이벤트 발행은 한 트랜잭션이다. 오류 시 중복 기록도 롤백한다. 웹훅 선도착과 지연 PG 응답이 최신 상태를 되돌리지 않게 한다. 병렬 재처리의 HTTP 호출 횟수 대신 실제 거래·환불과 커밋된 상태 전이·이벤트의 중복 방지를 보장한다.
- 설계 근거는 [ADR 0018](../adr/0018-payment-retry-boundaries.md), 별도 세션 지시서(`phases/3-payment`)는 완료 후 삭제되어 git 히스토리에만 남아 있다. payment 앱의 `PaymentListenerTests`가 트랜잭션 경계와 재처리를 검증하고, 분리된 앱 사이의 실제 호출 경로(웹훅 멱등, 만료 후 환불)는 `e2e` 모듈이 검증한다.

## 6.5 쿠폰 적용 Saga

보상 대상은 좌석과 쿠폰 두 가지다. 쿠폰 계약 이벤트는 `coupon` 루트에 있고 booking이 요청·해제·사용 확정을 발행한다.

```mermaid
sequenceDiagram
    actor U as 사용자
    participant B as booking
    participant C as coupon

    U->>B: PUT /api/v1/bookings/{id}/coupon (PENDING, 결제 요청 전)
    B->>B: 쿠폰 상태 RESERVING
    B-)C: CouponReservationRequested
    alt 적용 가능
        C->>C: ISSUED -> RESERVED (조건부 UPDATE, 할인액 계산)
        C-)B: CouponReserved
        B->>B: RESERVED, payable = list - discount
        Note over B,C: 제거·종료 뒤에 도착한 성공은 해당 시도로 해제 요청
    else 거부
        C-)B: CouponRejected
        B->>B: 쿠폰 없이 PENDING 유지, 사유 저장
    end

    U->>B: POST /api/v1/bookings/{id}/payments
    alt 쿠폰 RESERVING
        B-->>U: 409 COUPON_PENDING
    else 정상
        B-->>U: 202 (PaymentRequested.amount = payable)
    end

    alt 결제 성공, 확정
        B-)C: CouponUseConfirmed
        C->>C: RESERVED -> USED
    else 만료, 결제 실패, 시스템 취소, 결제 전 사용자 취소
        B-)C: CouponReleaseRequested
        C->>C: RESERVED -> ISSUED (복원)
    end
```

- 확정 후 환불은 쿠폰이 소멸하므로 해제를 보내지 않는다.
- 결제 요청 전이고 만료되지 않은 `PENDING` 예매에서는 `RESERVING` 쿠폰도 `DELETE /api/v1/bookings/{id}/coupon`으로 제거할 수 있다. 예매의 쿠폰 제거와 해당 시도의 해제 발행 기록은 함께 커밋된다. 사용자는 DELETE 성공 직후 정가로 결제를 요청할 수 있다.
- 예매가 쿠폰을 새로 적용할 때마다 시도 ID를 증가시킨다. 같은 쿠폰의 높은 시도는 같은 주문의 이전 예약을 승계할 수 있다. 해제·보상은 주문, 쿠폰, 시도가 일치하는 예약에 적용한다.
- 정리 Job(`releaseStaleCouponReservationsJob`)은 고아 예약의 시도를 기록하고 해제한다. 늦은 사용 확정은 같은 시도가 정리된 뒤 발급 행이 그대로일 때 복구하고 불일치를 기록한다. [ADR 0045](../adr/0045-coupon-reservation-attempts.md)
- 예약은 `ticketing.coupon.reservation-ttl`(기본 1h, 예매 hold 5분 + 결제 유예 30분보다 길게) 동안 유지하고, 정리 Job은 `reserved_until + ticketing.coupon.reservation-release-grace`(기본 10m)가 지난 RESERVED만 조건부 UPDATE로 복원한다.

## 6.6 선착순 발급

대기열과 입장 토큰은 쓰지 않고 Gateway rate limit(`coupon-claim`)만 건다. Redis 키 형식은 [redis.md](./redis.md#선착순-쿠폰-키-코어-coupon)를 본다. 발급 방식은 `ticketing.coupon.limited-claim.strategy`(`COUPON_LIMITED_CLAIM_STRATEGY`, 기본 `redis`)로 고르고, `db`는 비교 실험용 조건부 UPDATE 방식이다. 실행 중 전략 전환은 지원하지 않는다.

```mermaid
sequenceDiagram
    actor U as 사용자
    participant G as Gateway
    participant C as coupon
    participant R as Redis
    participant D as PostgreSQL

    U->>G: POST /api/v1/coupons/{definitionId}/claims
    G->>G: rate limit
    G->>C: 전달
    C->>R: Lua (중복 Set 확인, 재고 확인, DECR + SADD)
    alt 중복 또는 품절
        R-->>C: DUPLICATE / SOLD_OUT
        C-->>U: 409 COUPON_ALREADY_CLAIMED / COUPON_SOLD_OUT
    else 통과
        C->>D: INSERT issued_coupon (UNIQUE(definition_id, member_id))
        alt 성공
            C-->>U: 발급 완료
        else 유니크 위반 또는 DB 실패
            C->>R: 보상 Lua (INCR, SREM)
            C-->>U: 실패 응답
        end
    end
```

- 최종 방어선은 DB 유니크 제약이다. Redis만 믿고 발급을 확정하지 않는다.
- Redis 유실·불일치는 DB 기준(재고 = total - 발급 수, Set = 발급 회원)으로 보정한다.
- 유니크 위반(이미 받음)이면 Set만 유실된 것이므로 재고만 되돌리고 회원 표시는 남긴다. DB 예외는 재고와 회원 표시를 모두 되돌린 뒤 전파한다. 보정은 `reconcileCouponStockJob`이 맡는다.
