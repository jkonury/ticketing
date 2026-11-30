# 데이터 — PostgreSQL과 ERD (§5)

> [← 아키텍처 개요](../architecture.md) · 범위: §5 데이터 중 PostgreSQL 스키마 규칙, ERD, JPA·jOOQ 역할 분담
> 함께 보기: [redis.md](./redis.md)

## PostgreSQL

- 인스턴스 하나에 core DB와 전용 계정으로 접근하는 `payment_db`, `settlement_db`를 둔다. core는 모듈별 스키마를 쓴다. 기존 core 정산 스키마와 정산 배치 이력은 전환 후에도 보관한다. [ADR 0040](../adr/0040-payment-separate-database-same-instance.md), [ADR 0051](../adr/0051-settlement-database-cutover.md)
- **모듈 간 외래 키·조인 금지**
- `settlement`의 집계에 필요한 타 모듈 데이터는 이벤트로 받아 자기 스키마에 사본으로 쌓는다.
- 스키마 관리는 Flyway, jOOQ 코드는 Flyway가 만든 스키마에서 생성한다.

## booking 스키마 데이터

- **좌석 사본**: `booking`은 `catalog`의 `ScheduleRegistered`를 받아 `booking.schedule`과 `booking.schedule_seat`에 회차와 좌석·가격 사본을 둔다. `PerformanceSuspensionChanged`와 `PerformanceCancelled`를 받아 `booking.performance_sale`과 회차의 판매 가능 여부·취소 여부를 갱신한다.
- **`booking.sold_seat (schedule_id, seat_id)`**: 확정 시에만 행을 넣고 취소 시 지우는 테이블이며 여기에 유니크 제약을 둔다. 예매 좌석 테이블에 유니크를 걸면 취소·만료된 예매가 좌석을 계속 점유하기 때문이다.

## 테이블 구조 (ERD)

스키마별로 그린다. 스키마 밖의 ID 참조에는 주석을 붙인다. DDL은 각 앱의 `src/main/resources/db/migration/`에 있다. 세 DB가 각각 `batch` 스키마를 갖고, core DB와 `payment_db`는 이벤트 발행용 `public.event_publication`도 갖는다.

### member

```mermaid
erDiagram
    member ||--o{ refresh_token : "member_id"
    member {
        bigint id PK
        varchar email UK
        varchar password_hash
        varchar name
        varchar role
        varchar status "ACTIVE, SUSPENDED, CANCELLED"
        timestamptz created_at
    }
    refresh_token {
        bigint id PK
        bigint member_id FK
        varchar token_hash UK "SHA-256 해시만 저장"
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }
```

### catalog

```mermaid
erDiagram
    venue ||--o{ venue_seat : "venue_id"
    venue ||--o{ performance : "venue_id"
    performance ||--o{ performance_price : "performance_id"
    performance ||--o{ schedule : "performance_id"
    venue {
        bigint id PK
        varchar name
        timestamptz created_at
    }
    venue_seat {
        bigint id PK
        bigint venue_id FK
        varchar section
        varchar row_label
        int seat_number
        varchar grade "UK(venue_id, section, row_label, seat_number)"
    }
    performance {
        bigint id PK
        bigint organizer_id "member.member.id 값 참조"
        bigint venue_id FK
        varchar title
        text description
        varchar status "ACTIVE, SUSPENDED"
        bigint suspension_version "판매 상태 번호"
        timestamptz created_at
    }
    performance_price {
        bigint performance_id PK, FK
        varchar grade PK
        numeric price
    }
    schedule {
        bigint id PK
        bigint performance_id FK
        timestamptz starts_at "UK(performance_id, starts_at)"
        timestamptz created_at
    }
```

### booking

`schedule`, `schedule_seat`는 `ScheduleRegistered`로 받은 catalog 사본이다. `performance_sale`은 마지막으로 반영한 공연의 판매 가능 여부, 취소 여부, 상태 번호를 기록한다. `schedule.cancelled`와 `performance_sale.cancelled`의 기본값은 `false`다.

```mermaid
erDiagram
    booking ||--o{ booking_seat : "booking_id"
    schedule ||--o{ schedule_seat : "schedule_id (FK 없음)"
    performance_sale ||--o{ schedule : "performance_id (FK 없음)"
    performance_sale {
        bigint performance_id PK "catalog.performance.id 사본"
        boolean sale_enabled
        boolean cancelled
        bigint status_version
    }
    schedule {
        bigint schedule_id PK "catalog.schedule.id 사본"
        bigint performance_id
        varchar performance_title
        bigint organizer_id
        timestamptz starts_at
        timestamptz received_at
        boolean sale_enabled
        boolean cancelled
    }
    schedule_seat {
        bigint schedule_id PK
        bigint seat_id PK
        varchar grade
        varchar label
        numeric price
    }
    booking {
        bigint id PK
        bigint member_id "member 값 참조"
        bigint schedule_id "값 참조, FK 없음"
        varchar status
        numeric total_amount
        varchar hold_token
        varchar idempotency_key "UK(member_id, idempotency_key)"
        timestamptz expires_at
        timestamptz payment_requested_at
        timestamptz confirmed_at
        timestamptz cancelled_at
        varchar cancel_reason
        bigint coupon_issued_id "coupon 값 참조, FK 없음"
        bigint coupon_attempt_id "예매별 마지막 시도, 기존 0"
        varchar coupon_state "RESERVING, RESERVED, REJECTED"
        numeric discount_amount "기본 0"
        varchar coupon_reject_reason
        timestamptz created_at
        bigint version "낙관적 락"
    }
    booking_seat {
        bigint booking_id PK, FK
        bigint seat_id PK
        numeric price
    }
    sold_seat {
        bigint schedule_id PK "유니크: (schedule_id, seat_id)"
        bigint seat_id PK
        bigint booking_id "값 참조, FK 없음"
        timestamptz sold_at
    }
```

### payment (`payment_db`)

```mermaid
erDiagram
    payment {
        bigint id PK
        bigint order_id UK "booking.booking.id 값 참조"
        bigint member_id "member 값 참조"
        numeric(12,0) amount
        varchar status "REQUESTED, SUCCEEDED, FAILED, REFUND_REQUESTED, REFUNDED"
        varchar idempotency_key UK
        varchar pg_transaction_id UK
        text failure_reason
        timestamptz requested_at
        timestamptz approved_at
        timestamptz failed_at
        timestamptz refund_requested_at
        timestamptz refunded_at
        bigint version
    }
    webhook_event {
        varchar event_id PK "웹훅 중복 제거"
        varchar type
        varchar transaction_id "pg_transaction_id 값 참조"
        timestamptz received_at
    }
    pg_transaction_snapshot {
        date target_date PK
        varchar(100) transaction_id PK
        bigint order_id "booking 값 참조"
        numeric amount
        varchar(32) status
        timestamptz requested_at
        timestamptz approved_at
        timestamptz refunded_at
        timestamptz fetched_at
    }
    reconciliation_mismatch {
        date target_date PK
        bigint order_id PK "booking 값 참조"
        varchar(32) mismatch_type PK
        varchar(100) pg_transaction_id
        varchar(32) pg_status
        numeric pg_amount
        bigint internal_payment_id
        varchar internal_status
        numeric internal_amount
        timestamptz detected_at
    }
```

### settlement

`settlement_db`의 `settlement` 스키마는 판매·환불 사본과 일별 결과를 저장한다.

```mermaid
erDiagram
    booking_sale {
        bigint booking_id PK
        bigint performance_id
        bigint organizer_id
        bigint schedule_id
        integer seat_count "기존 사본은 NULL"
        numeric(12,0) amount "결제 금액"
        numeric(12,0) list_amount "정가"
        numeric(12,0) discount_amount "쿠폰 할인액"
        timestamptz confirmed_at
        timestamptz received_at
    }
    booking_refund {
        bigint booking_id PK
        bigint performance_id
        bigint organizer_id
        varchar reason
        timestamptz cancelled_at
        timestamptz received_at
    }
    daily_settlement {
        date settlement_date PK
        bigint performance_id PK
        bigint organizer_id
        integer sale_count
        numeric sale_amount "정가(list_amount) 합계"
        integer refund_count
        numeric refund_amount "환불 건의 정가 합계"
        numeric net_amount
        numeric(5,4) fee_rate
        numeric fee_amount
        numeric payout_amount
        numeric platform_discount_amount "판매 건 discount_amount 합계, ADR 0036"
        timestamptz calculated_at
    }
    daily_sales_stats {
        date stats_date PK
        bigint schedule_id PK
        bigint performance_id
        bigint organizer_id
        bigint sale_count
        bigint seat_count
        bigint unknown_seat_sale_count
        numeric sale_amount
        bigint refund_count
        numeric refund_amount
        numeric net_amount
        timestamptz calculated_at
    }
```

`daily_sales_stats`는 `(performance_id, stats_date)` 인덱스로 공연별 기간 조회를 지원한다.

### coupon

`issued_coupon`의 `(definition_id, member_id)` 유니크 제약이 중복 발급의 최종 방어선이다(ADR 0037). `booking`은 발급 쿠폰 ID와 시도 ID를 값으로 보관한다.

```mermaid
erDiagram
    coupon_definition ||--o{ issued_coupon : "definition_id"
    issued_coupon ||--o{ reservation_attempt : "issued_coupon_id"
    coupon_definition {
        bigint id PK
        varchar name
        varchar description
        varchar discount_type "FIXED, RATE"
        numeric discount_value
        numeric max_discount
        numeric min_order_amount
        bigint performance_id "catalog 값 참조, FK 없음"
        timestamptz valid_from
        timestamptz valid_until
        varchar issue_mode "UNLIMITED, LIMITED, DIRECT"
        integer total_quantity
        integer remaining_quantity "DB 조건부 UPDATE 전략 전용"
        varchar status "ACTIVE, STOPPED"
        timestamptz issue_started_at
        timestamptz created_at
        bigint version "낙관적 락"
    }
    issued_coupon {
        bigint id PK
        bigint definition_id FK
        bigint member_id "member 값 참조 UK(definition_id, member_id)"
        varchar status "ISSUED, RESERVED, USED, REVOKED, EXPIRED"
        bigint order_id "booking 값 참조"
        bigint reservation_attempt_id "현재 예약 또는 사용 시도"
        numeric discount_amount
        timestamptz reserved_until
        timestamptz issued_at
        timestamptz used_at
        bigint version "낙관적 락"
    }
    reservation_attempt {
        bigint issued_coupon_id PK, FK
        bigint order_id PK
        bigint attempt_id "해당 주문의 마지막 시도"
        varchar reject_reason
        bigint released_version "해제 후 사용 확정을 복구할 수 있는 발급 행 버전"
    }
    use_mismatch {
        bigint id PK
        bigint issued_coupon_id
        bigint order_id
        varchar previous_status
        timestamptz detected_at
        varchar detail
    }
```

`reservation_attempt`는 마지막 시도를 기억해 과거 요청의 재예약을 방지한다. `use_mismatch`는 해제 후 사용 확정을 복구할 때 이전 상태를 남긴다. [ADR 0045](../adr/0045-coupon-reservation-attempts.md)

### audit

```mermaid
erDiagram
    admin_action {
        bigint id PK
        bigint actor_id "member 값 참조"
        varchar action
        varchar target_type
        varchar target_id
        jsonb detail
        timestamptz occurred_at
        uuid source_event_id "UK, 이벤트 재전달 멱등"
    }
```

## JPA와 jOOQ 역할 분담

- 명령(쓰기): JPA. JPA로 표현할 수 없는 쓰기(`ON CONFLICT` upsert, 엔티티 없는 테이블)는 jOOQ DSL. 문자열 SQL은 쓰지 않는다
- 조회(목록, 통계, 정산 집계): jOOQ
- 출력 포트를 `CommandPort` / `QueryPort`로 나누고 어댑터를 각각 구현한다.
