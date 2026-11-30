# 아키텍처

구현 순서와 진행 상태는 [roadmap.md](./roadmap.md), 결정별 대안과 선택 이유는 [adr/](./adr/README.md)를 본다.

## 문서 구성

이 문서는 전체 그림(§1–§4, §11)을 담고, 구현 상세는 아래 문서로 나눈다. 절 번호는 분리 전과 같다.

| 문서 | 절 | 내용 |
|---|---|---|
| [architecture/erd.md](./architecture/erd.md) | §5 | PostgreSQL 스키마 규칙, ERD, JPA·jOOQ 역할 분담 |
| [architecture/redis.md](./architecture/redis.md) | §5 | Redis 용도, 대기열·좌석 선점 키 형식 |
| [architecture/flows.md](./architecture/flows.md) | §6 | 대기열·입장, 좌석 선점, 예매 시퀀스, 상태 전이, 결제 |
| [architecture/integrations.md](./architecture/integrations.md) | §7, §8, §10 | 인증·인가, BFF, 외부 연동(fake-pg 계약) |
| [architecture/batch.md](./architecture/batch.md) | §9 | Batch Job과 정산·대사 규칙 |
| [architecture/events.md](./architecture/events.md) | §4 | 이벤트 카탈로그: 도메인 이벤트, 좌석 Stream, SSE 이벤트 |
| [architecture/data-ownership.md](./architecture/data-ownership.md) | §5 | 데이터 소유: 스키마·Redis 키 소유자와 접근 방법 |
| [architecture/api-conventions.md](./architecture/api-conventions.md) | §7, §8 | API 규약: 인증, 헤더, 오류 형식, 페이지네이션, API 목록 |

## 1. 프로젝트 개요

| 항목 | 내용 |
|---|---|
| 목적 | 학습 겸 포트폴리오. 스택의 각 요소가 실제 필요에 의해 쓰이는 것이 기준 |
| 인원·기한 | 1인, 기한 없음 |
| 도메인 | 공연/티켓 예매 (지정석) |
| 저장소 | 모노레포 `ticketing` |
| 기본 패키지 | `io.github.ticketing` |
| 장기 계획 | Modulith → MSA + k8s |

도메인 선정 이유: 대기열, 좌석 선점, 결제, 정산이 모듈 경계로 나뉘고, 트랜잭션 중심 코어(MVC)와 실시간 팬아웃(WebFlux+SSE)이 자연스럽게 분리된다.

## 2. 기술 스택

| 영역 | 선택 |
|---|---|
| 언어 | 전부 Kotlin (JPA용 `allopen`, `noarg` 플러그인 사용) |
| 런타임 | Java 25 (LTS) |
| 프레임워크 | Spring Boot 4.x 최신 안정판 |
| 빌드 | Gradle Kotlin DSL, 멀티 모듈 |
| 코어 웹 | Spring WebMVC + Virtual Thread |
| 실시간 웹 | Spring WebFlux + Coroutines + SSE |
| Gateway | Spring Cloud Gateway (WebFlux) |
| 모듈화 | Spring Modulith |
| 영속성 | JPA(쓰기) + jOOQ(조회·집계), Flyway |
| DB | PostgreSQL |
| 캐시·메시징 | Redis (캐시, 좌석 선점, 대기열, Streams), Kafka (결제 계약 이벤트 외부화) |
| 배치 | Spring Batch |
| 보안 | Spring Security, JWT |
| 프런트 | Next.js 최신 안정판 (App Router) + TypeScript, BFF 역할 |

### 확정 버전

| 항목 | 버전 | 비고 |
|---|---|---|
| Java | 25 (Temurin) | toolchain으로 고정 |
| Kotlin | 2.3.21 | |
| Spring Boot | 4.1.2 | |
| Spring Modulith | 2.1.1 | BOM으로 관리 |
| Spring Cloud | 2025.1.4 | Gateway는 `spring-cloud-starter-gateway-server-webflux` |
| jOOQ | 3.21.9 | Boot BOM 관리. 코드 생성은 Testcontainers + Flyway 기반 |
| Gradle | 9.8.2 | wrapper |
| PostgreSQL / Redis | 18.3-alpine / 8.6.2-alpine | Compose, Testcontainers 공통 |
| Kafka | apache/kafka 4.3.2 | Compose 단일 KRaft 브로커 |
| S3 호환 객체 저장소 | RustFS(개발·CI) | 공연 포스터, S3 SDK로 접근 ([ADR 0053](./adr/0053-poster-storage-rustfs.md)) |
| Next.js | 16.4.6 | App Router |
| Node.js | 24 | web 런타임 |

버전은 `gradle/libs.versions.toml`이 기준이다. Boot BOM이 관리하는 라이브러리(jOOQ, Flyway, Testcontainers)는 BOM을 따른다.

### 빌드 구조 메모

- 공통 빌드 설정은 `build-logic/`의 convention plugin(`ticketing.kotlin-conventions`, `ticketing.kotlin-quality`(ktlint·detekt), `ticketing.spring-conventions`, `ticketing.jpa-conventions`, `ticketing.no-database`(DB 의존성 금지 검증))에 둔다. DB가 없어야 하는 모듈(`realtime`, `gateway` 등)은 `no-database`를 적용한다.
- `common` 모듈(`ticketing.library-conventions`)은 앱 간 공용 클래스(`DomainException`, `ApiExceptionHandler`, `KeysetItemReader`, `Clock` 빈)를 담는다. 패키지는 루트 `io.github.ticketing`를 유지해 Modulith 모듈로 잡히지 않고, 빈은 루트 패키지가 다른 앱도 쓸 수 있게 auto-configuration(`CommonAutoConfiguration`, `ApiExceptionHandler`)으로 노출한다. 루트 패키지가 같은 앱(core)에서는 `ApiExceptionHandler`가 컴포넌트 스캔으로 먼저 등록되고 imports 항목은 무시되며, 빈이 하나인 것은 `CommonBeansTests`가 검증한다. 웹·Batch 의존은 `compileOnly`다.
- `contract` 모듈은 프로세스 경계를 넘는 계약 이벤트 7종(결제 5종, `BookingConfirmed`, `BookingCancelled`)을 담는다. 패키지는 기존 `io.github.ticketing.payment`·`booking`을 유지해 FQCN과 `event_publication` 호환성을 지킨다. JSON 형식은 골든 파일 테스트로 고정한다([ADR 0042](adr/0042-contract-module-keeps-packages-and-json-compat-rules.md)).
- jOOQ 생성 코드의 패키지는 `ticketing.jooq`다. Modulith는 `io.github.ticketing`의 직계 하위 패키지를 모두 모듈로 보므로 루트 밖에 둔다.
- Modulith 모듈 선언은 Kotlin에 `package-info`가 없어 `core/src/main/java/.../<모듈>/package-info.java`에 둔다 (Java 파일은 이것뿐).
- Modulith 이벤트 발행 레지스트리 테이블(`event_publication`)은 `public` 스키마에 둔다.

## 3. 시스템 구성

```
브라우저
  ├─ 일반 요청 ──▶ Next.js BFF ──▶ Gateway ──▶ 코어 (Modulith, MVC+VT)
  ├─ SSE(단기 티켓) ───────────▶ Gateway ──▶ 실시간 앱 (WebFlux+Coroutines)
  └─ 포스터 PUT(presigned URL)·GET(공개) ──▶ S3 호환 객체 저장소

코어 ──▶ PostgreSQL (모듈별 스키마)
코어 ──▶ Redis (좌석 선점, 좌석 스냅샷, Streams 발행)
코어 ──▶ S3 호환 객체 저장소 (포스터 검증·공개)
코어 ──▶ Kafka ──▶ payment 앱 (PaymentRequested·RefundRequested)
payment 앱 ──▶ Kafka ──▶ 코어 (PaymentSucceeded·PaymentFailed·PaymentRefunded)
core-batch, payment-batch ──▶ Kafka (이벤트 발행, 리스너 미기동)
payment 앱 ──▶ payment_db (같은 PostgreSQL 인스턴스의 별도 DB)
코어 ──▶ Kafka ──▶ settlement 앱 (BookingConfirmed·BookingCancelled)
settlement 앱, settlement-batch ──▶ settlement_db (같은 PostgreSQL 인스턴스의 별도 DB)
실시간 앱 ──▶ Redis (대기열, Streams 구독)   ※ PostgreSQL 접근 없음
payment 앱 ──▶ 가짜 PG 서버 (결제 요청) / 가짜 PG ──▶ payment 앱 (웹훅, Gateway를 거치지 않는 직접 호출)
브라우저·BFF ──▶ Gateway ──▶ payment 앱 (GET /api/v1/payments/**)
브라우저·BFF ──▶ Gateway ──▶ settlement 앱 (/api/v1/settlements, /api/v1/admin/settlements, /api/v1/admin/sales-stats/**)
```

### 배포 단위

| 단위 | 루트 패키지 | 역할 |
|---|---|---|
| `core` | `io.github.ticketing` | Modulith. member, catalog, booking, coupon, notification, audit와 결제 계약 이벤트를 담는다 |
| `core-batch` | `io.github.ticketing` (core 코드 공유) | Spring Batch 실행 모듈. Kafka 발행 가능, 리스너 미기동. 추후 k8s CronJob |
| `payment` | `io.github.ticketing` (패키지 `io.github.ticketing.payment`) | 결제 요청·환불·웹훅 처리·결제 조회. WebMVC + Virtual Thread, 포트 18085. 전용 DB `payment_db`와 자체 `event_publication`을 쓴다. 웹훅은 fake-pg가 직접 호출한다 |
| `payment-batch` | `io.github.ticketing` (payment 코드 공유) | 결제 대사 Job(`paymentReconciliationJob`) 실행 모듈. 배치 메타데이터는 `payment_db`의 `batch` 스키마. 추후 k8s CronJob |
| `settlement` | `io.github.ticketing.settlement` | 예매 확정·취소를 Kafka에서 수신하고 주최자·관리자 정산 조회와 관리자 판매 통계 조회를 제공한다. WebMVC + Virtual Thread, 포트 18086, 전용 DB `settlement_db` |
| `settlement-batch` | `io.github.ticketing.settlement` (settlement 코드 공유) | 일별 정산(`dailySettlementJob`)과 판매 통계(`dailySalesStatsJob`)를 실행한다. 결과와 새 배치 메타데이터는 `settlement_db`에 저장한다 |
| `realtime` | `io.github.ticketing.realtime` | 대기열, SSE push. 상태 없음(Redis만 사용) |
| `gateway` | `io.github.ticketing.gateway` | 라우팅, JWT·입장 토큰·SSE 티켓 검증, rate limit |
| `fake-pg` | `io.github.ticketing.fakepg` | 지연·실패·중복 웹훅을 재현하는 가짜 PG |
| `web` | - | Next.js BFF + 화면 |

한 JVM 앱에는 웹 스택이 하나만 올라가므로 MVC와 WebFlux는 배포 단위로 분리한다.

`payment`는 M6 3단계에서 core에서 분리됐다([ADR 0040](./adr/0040-payment-separate-database-same-instance.md), [M6 계획](./plans/m6-msa.md)). Gateway는 `/api/v1/payments/**`를 payment 앱으로 보내고, `/api/v1/payments/webhooks` 하위 경로는 어떤 인증 상태에서도 404로 막는다. 웹훅 서명 검증과 `event_id` 멱등은 payment 앱이 맡는다. 결제 계약 이벤트 5종은 Kafka로만 오간다. 결제 DB 데이터 이전 절차는 [runbook](./runbook.md)을 따른다.

M6 4단계에서 정산 앱을 분리했다. 기존 환경은 점검 창에 판매·환불 사본과 일별 정산 결과를 `settlement_db`로 옮긴다. 전환 전 정산 배치 실행 이력과 옛 정산 스키마는 core DB에 보관한다. [ADR 0051](./adr/0051-settlement-database-cutover.md), [정산 이전 런북](./runbook.md#10-정산-db-이전-core-db-settlement-스키마--settlement_db)

### 컨테이너 이미지

JVM 앱과 Batch는 [공통 Dockerfile](../docker/jvm.Dockerfile)에서 호스트 또는 CI가 빌드한 모듈별 `bootJar`를 레이어로 나눠 JRE 25 이미지에 복사한다. web은 [별도 Dockerfile](../docker/web.Dockerfile)에서 Next.js standalone 출력과 정적 파일을 Node 24 이미지에 담는다. [이미지 빌드 스크립트](../scripts/image/build.sh)는 배포 단위별로 `ticketing/<모듈>:local` 이미지를 만든다. [ADR 0056](./adr/0056-container-images-per-module.md)

[앱 오버레이](../compose.apps.yaml)를 [기본 인프라 구성](../compose.yaml)과 함께 사용하면 서비스 이름으로 앱과 인프라를 연결하고, readiness를 확인하며 기동한다. Gateway와 web은 호스트의 루프백에서 접근할 수 있고 Batch는 필요할 때 일회성 컨테이너로 실행한다. 연결 정보와 비밀 값은 실행 시 환경 변수로 주입한다. [기동 절차](./runbook.md#22-컨테이너-이미지로-기동)

## 4. 코어 모듈 (Modulith)

Spring Modulith는 메인 클래스 패키지의 직계 하위 패키지를 모듈로 인식한다. 따라서 `io.github.ticketing.<모듈명>` 구조가 곧 모듈 경계다.

| 모듈 | 책임 | 구조 |
|---|---|---|
| `member` | 회원 가입, 로그인, JWT 발급, 역할 | 계층형 |
| `catalog` | 공연·장르·포스터, 회차, 공연장, 좌석 배치 | 계층형 |
| `booking` | 좌석 선점, 예매 생성·확정·만료·취소 | 헥사고날 |
| `coupon` | 쿠폰 정의·발급·예약·사용 확정, 선착순 발급 | 헥사고날 |
| `audit` | 관리자 행위 감사 로그. 예매 강제 취소와 공연 취소의 처리자·사유 기록 | 계층형 |
| `notification` | 알림 (현재는 로그 출력) | 계층형 |

대기열(`queue`)은 코어가 아니라 `realtime` 앱 소유다. 코어는 대기열의 존재를 모른다.

결제(`payment`)도 코어 모듈이 아니라 별도 앱이다(헥사고날 구조는 그대로). core의 `io.github.ticketing.payment` 패키지에는 contract의 결제 계약 이벤트 5종만 있고, Modulith는 이를 `payment` 모듈로 인식해 `booking`이 이 이벤트에만 의존한다.

### 모듈 규칙

- 모듈 간 호출은 **Modulith 이벤트**와 이벤트 발행 레지스트리로 한다. 프로세스 경계를 넘는 결제 계약 5종과 예매 확정·취소는 Kafka로 외부화해 `@KafkaListener`로 소비한다. 로컬 이벤트와 예매 알림은 `@ApplicationModuleListener`로 소비한다. [이벤트 카탈로그](./architecture/events.md#kafka-외부화-대상-m6)
- 다른 모듈의 데이터는 ID 참조와 이벤트로만 접근한다.
- 경계와 의존 방향은 Modulith 검증 테스트(`ApplicationModules.verify()`)와 ArchUnit으로 강제한다.
- **결제 계약 이벤트의 소유**: `PaymentRequested`, `RefundRequested`, `PaymentSucceeded`, `PaymentFailed`, `PaymentRefunded`는 모두 `payment` 패키지(`io.github.ticketing.payment`, 구현은 `contract` 모듈)에 둔다. core 안의 의존 방향은 `booking → payment`(이벤트만) 하나다. payment 앱은 예매를 모르고 `orderId`만 안다. 양쪽이 각자 이벤트를 소유하면 순환이 생겨 `ApplicationModules.verify()`가 실패한다. [ADR 0017](./adr/0017-payment-owns-payment-events.md) 참고.

### 헥사고날 모듈의 패키지 구조

Kotlin 키워드와 겹치지 않도록 입력 측 패키지는 `provided`, 출력 측 패키지는 `required`로 명명한다. [ADR 0016](./adr/0016-provided-required-packages.md) 참고.

```
io.github.ticketing.booking
├── domain            순수 도메인 모델, 프레임워크 의존 없음
├── application
│   ├── port.provided 유스케이스 인터페이스
│   ├── port.required CommandPort(쓰기) / QueryPort(조회) 분리
│   └── service       유스케이스 구현
└── adapter
    ├── provided.web  컨트롤러
    ├── provided.event 이벤트 리스너
    └── required
        ├── jpa       CommandPort 구현
        ├── jooq      QueryPort 구현
        └── redis     좌석 선점 등
```

### 모듈 의존 다이어그램

Modulith `Documenter`가 생성한다(`DocumentationTests`, 출력 `docs/modulith/`). 기본 `test`에서는 생성하지 않는다. 모듈 의존을 바꾸면 `./gradlew :core:modulithDocs`로 다시 생성해 바뀐 `.puml`을 함께 커밋한다.

- [전체 모듈 의존](./modulith/components.puml)
- 모듈별 다이어그램은 [audit](./modulith/module-audit.puml), [booking](./modulith/module-booking.puml), [catalog](./modulith/module-catalog.puml), [payment](./modulith/module-payment.puml), [coupon](./modulith/module-coupon.puml), [member](./modulith/module-member.puml), [notification](./modulith/module-notification.puml)에 있다.

의존 방향은 `booking → catalog`(회차·판매 상태 사본과 공연 취소), `booking → payment`(결제 계약 이벤트), `notification → booking`(예매 알림), `booking → coupon`(쿠폰 계약 이벤트), `audit → member`, `audit → catalog`, `audit → coupon`, `audit → booking`(관리자 행위 이벤트)이다. 쿠폰 계약 이벤트(예약 요청·예약됨·거부·해제 요청·사용 확정 5종)는 순환을 막으려고 `coupon` 루트에 두고, 요청·해제·사용 확정은 booking이 발행한다. [ADR 0017](./adr/0017-payment-owns-payment-events.md), [ADR 0035](./adr/0035-coupon-module-reservation-saga.md)

### 이벤트 목록

이벤트 클래스는 발행 모듈의 루트 패키지에 둔다. 금액은 `BigDecimal`(원 단위), 시각은 `Instant`다.

| 이벤트 | 발행 모듈 | 구독 모듈 | 페이로드 |
|---|---|---|---|
| `ScheduleRegistered` | catalog | booking | `scheduleId`, `performanceId`, `performanceTitle`, `organizerId`, `startsAt`, `seats`(`seatId`, `grade`, `label`, `price`) |
| `PaymentRequested` | booking(core) | payment(앱) | `orderId`(=예매 ID), `memberId`, `amount`, `idempotencyKey`, `requestedAt` |
| `RefundRequested` | booking(core) | payment(앱) | `orderId`, `reason`, `requestedAt` |
| `PaymentSucceeded` | payment(앱) | booking(core) | `paymentId`, `orderId`, `amount`, `paidAt` |
| `PaymentFailed` | payment(앱) | booking(core) | `paymentId`, `orderId`, `reason`, `failedAt` |
| `PaymentRefunded` | payment(앱) | booking(core) | `paymentId`, `orderId`, `refundedAt` |
| `PerformanceSuspensionChanged` | catalog | booking, audit | `eventId`, `actorId`, `performanceId`, `saleEnabled`, `version`, `reason`, `changedAt` |
| `PerformanceCancelled` | catalog | booking, audit | `eventId`, `actorId`, `performanceId`, `version`, `reason`, `cancelledAt` |
| `BookingConfirmed` | booking | notification, settlement | `bookingId`, `memberId`, `scheduleId`, `performanceId`, `organizerId`, `seatIds`, `amount`(결제 금액 = `listAmount` − `discountAmount`), `listAmount`(정가), `discountAmount`(쿠폰 할인액), `confirmedAt` |
| `BookingCancelled` | booking | notification, settlement | `bookingId`, `memberId`, `scheduleId`, `performanceId`, `organizerId`, `reason`, `refundRequired`, `cancelledAt` |
| `BookingForceCancelled` | booking | audit | `eventId`, `actorId`, `bookingId`, `reason`, `cancelledAt` |
| `CouponReservationRequested` | booking | coupon | `orderId`, `memberId`, `issuedCouponId`, `performanceId`, `listAmount`, `requestedAt`, `reservationAttemptId` |
| `CouponReserved` | coupon | booking | `orderId`, `issuedCouponId`, `discountAmount`, `reservationAttemptId` |
| `CouponRejected` | coupon | booking | `orderId`, `issuedCouponId`, `reason`, `reservationAttemptId` |
| `CouponReleaseRequested` | booking | coupon | `orderId`, `issuedCouponId`, `reason`, `reservationAttemptId` |
| `CouponUseConfirmed` | booking | coupon | `orderId`, `issuedCouponId`, `confirmedAt`, `reservationAttemptId` |
| `MemberRoleChanged` | member | audit | `actorId`, `memberId`, `from`, `to`, `changedAt` |
| `MemberSuspensionChanged` | member | audit | `eventId`, `actorId`, `memberId`, `from`, `to`, `reason`, `changedAt` |
| `CouponDefinitionCreated` | coupon | audit | `eventId`, `actorId`, `definitionId`, `name`, `occurredAt` |
| `CouponDefinitionUpdated` | coupon | audit | `eventId`, `actorId`, `definitionId`, `changedFields`, `occurredAt` |
| `CouponDefinitionStopped` | coupon | audit | `eventId`, `actorId`, `definitionId`, `occurredAt` |
| `CouponsGranted` | coupon | audit | `eventId`, `actorId`, `definitionId`, `memberIds`, `occurredAt` |
| `CouponRevoked` | coupon | audit | `eventId`, `actorId`, `issuedCouponId`, `definitionId`, `memberId`, `occurredAt` |
| `BookingExpired` | booking | 없음(notification) | `bookingId`, `memberId`, `scheduleId`, `expiredAt` |

- 쿠폰 Saga의 시도 ID는 예매별로 증가한다. 쿠폰은 발급 쿠폰·주문별 마지막 시도를 보존한다. 기존 행과 ID가 없는 이벤트는 시도 `0`으로 처리한다. [ADR 0045](./adr/0045-coupon-reservation-attempts.md)
- audit는 쿠폰 관리자 행위 이벤트 5종(정의 생성·수정·중지, 직접 지급, 회수)과 `MemberRoleChanged`, `MemberSuspensionChanged`, `PerformanceSuspensionChanged`, `PerformanceCancelled`, `BookingForceCancelled`를 구독한다. `eventId`가 있는 이벤트는 `audit.admin_action.source_event_id` 유니크 제약으로 멱등하게 기록한다. 취소 기록에는 관리자가 입력한 사유가 들어간다. [쿠폰 계획서](./backup/plans/m5-5-coupon.md), [ADR 0052](./adr/0052-admin-intervention-states.md), [ADR 0054](./adr/0054-admin-force-cancel-and-performance-cancel.md)
- 결제 계약 이벤트 5종(`PaymentRequested`, `RefundRequested`, `PaymentSucceeded`, `PaymentFailed`, `PaymentRefunded`)은 `payment` 패키지에 있다. 발행자는 위 표와 같고 프로세스 사이는 Kafka로 전달한다([events.md](./architecture/events.md#kafka-외부화-대상-m6)).
- 로컬 이벤트 구독자는 `adapter.provided.event`의 `@ApplicationModuleListener`다. booking의 `ScheduleRegisteredListener`가 그 예다. 결제 계약 이벤트는 `@KafkaListener`로 받는다. booking은 `PaymentResultListener`, payment 앱은 `PaymentRequestListener`, `RefundRequestListener`다. `PaymentRefunded`는 booking이 로그만 남긴다. notification은 `BookingNotificationListener`로 확정·취소를 로그에 남긴다. 로그는 재전달 시 중복될 수 있으며 실제 알림 발송 시 영속적인 중복 방지가 필요하다.

## 5. 데이터

- PostgreSQL 인스턴스 하나에 core DB, 결제 전용 `payment_db`, 정산 전용 `settlement_db`를 둔다. 앱 계정은 자기 DB에만 접속하며 모듈 간 외래 키와 조인은 금지한다. 로컬 Compose의 관리자 계정은 DB와 계정을 준비하는 슈퍼유저다. 스키마와 테이블의 소유자는 [데이터 소유](./architecture/data-ownership.md)와 [ERD](./architecture/erd.md)를 본다.
- booking의 불변 좌석 사본은 요청 좌석 단위 Redis 캐시로 읽고 누락·장애 시 DB에서 조회한다. 캐시는 커밋 후 채운다([ADR 0025](./adr/0025-booking-seat-copy-cache.md)).
- 선착순 쿠폰 발급은 Redis Lua로 재고와 회원 중복 Set을 원자적으로 처리한 뒤 동기 DB INSERT를 하고, 최종 방어선은 DB `(정의, 회원)` 유니크 제약이다. Redis–DB 불일치는 `reconcileCouponStockJob`이 DB 기준으로 보정한다([ADR 0037](./adr/0037-limited-coupon-claim-redis-lua.md)).
- Redis는 좌석 선점·스냅샷·Streams, 대기열, 입장 토큰, SSE 티켓, rate limit, 조회 캐시에 쓴다. 용도와 키 형식은 [redis.md](./architecture/redis.md)를 본다.

## 6. 핵심 흐름

상세는 [flows.md](./architecture/flows.md)를 본다.

- [6.1 대기열과 입장](./architecture/flows.md#61-대기열과-입장): 대기열 등록, 입장 토큰, Gateway·realtime 규칙
- [6.2 좌석 선점](./architecture/flows.md#62-좌석-선점): 1회 최대 4매, TTL 5분, Lua 전부 성공 또는 전부 실패
- [6.2.1 예매 흐름 시퀀스](./architecture/flows.md#621-예매-흐름-시퀀스-대기열-제외)
- [6.3 예매 상태 전이](./architecture/flows.md#63-예매-상태-전이)
- [6.4 결제(이벤트 기반)](./architecture/flows.md#64-결제-이벤트-기반): 가짜 PG, 자동 환불 조건, 트랜잭션 구조
- [6.5 쿠폰 적용 Saga](./architecture/flows.md#65-쿠폰-적용-saga): 예약·거부·해제·사용 확정 (M5.5)
- [6.6 선착순 발급](./architecture/flows.md#66-선착순-발급): Redis Lua + DB 유니크 (M5.5)

## 7. 인증·인가

`member` 모듈이 JWT를 발급하고 BFF가 토큰을 보관·갱신한다. SSE는 BFF를 거치지 않고 단기 SSE 티켓으로 Gateway에 직접 연결한다. 역할은 USER·ORGANIZER·ADMIN이며 ADMIN은 `.env` 이메일 부트스트랩으로만 만들어진다(M5.5). 상세는 [integrations.md](./architecture/integrations.md)를 본다.

Gateway의 요청 한도는 검증된 회원 ID 또는 클라이언트 IP에 적용한다. 비회원은 증명된 ingress의 단일 IP를 사용하며, 전달값을 검증할 수 없는 요청은 실제 TCP 연결 주소를 사용한다. [ADR 0046](./adr/0046-attested-client-ip.md)

web 전 화면의 편집형 디자인, 모션 및 접근성 기준은 [ADR 0057](adr/0057-editorial-ui.md)과 [UI 가이드](ui-guide.md)를 따른다.

## 8. BFF (Next.js)

일반 API 요청은 모두 BFF를 거치며 조합 화면(공연 상세, 마이페이지, 주최자 대시보드)을 만든다. 상세는 [integrations.md](./architecture/integrations.md)를 본다.

## 9. Batch

`dailySettlementJob`과 `dailySalesStatsJob`은 `settlement-batch`, `paymentReconciliationJob`은 `payment-batch`가 실행한다. `core-batch`는 미결제 예매 만료, 좌석 스냅샷 보정, 쿠폰 예약 해제와 쿠폰 재고 보정을 실행한다. [Batch 파라미터와 규칙](./architecture/batch.md)

## 10. 외부 연동

결제는 직접 만든 가짜 PG 서버로 대체하고 payment 앱의 출력 포트로 추상화한다. 알림은 로그 출력으로 시작한다. fake-pg 연동 계약은 [integrations.md](./architecture/integrations.md)를 본다.

## 11. 개발 환경과 테스트

- 로컬 실행은 Docker Compose의 PostgreSQL·Redis·Kafka·RustFS를 쓴다. `object-storage`는 기본 주소 `127.0.0.1:19010`에 바인딩하고, `object-storage-init`이 포스터 버킷의 공개 조회 정책을 설정한다. nginx 도메인으로 접속할 때는 `.env.example`에 있는 포스터 주소·CORS 설정을 적용하고 nginx 템플릿을 다시 설치한다. 가짜 PG는 `scripts/dev/run.sh --fake-pg`, payment 앱은 `scripts/dev/run.sh --payment`로 별도 실행한다.
- 통합 테스트: Testcontainers (PostgreSQL·Kafka 등)
- 모듈 테스트: Modulith 모듈 단위 테스트(`@ApplicationModuleTest`)
- 동시성 테스트: 같은 좌석에 대한 동시 선점·확정
- E2E: `e2e` 모듈과 `scripts/e2e/run.sh`가 Compose 스택과 fake-pg·core·payment·settlement·realtime 두 인스턴스(A, B)·gateway, 총 일곱 개의 JVM 프로세스를 띄운다. 대기열부터 예매 확정과 좌석 SSE까지의 흐름, 입장 토큰 차단, 정산 배치와 주최자 조회를 검증한다. `./scripts/e2e/run.sh --web`은 여기에 web(Playwright)을 추가해 전체 예매 시나리오와 JWT 비노출을 검사한다. `build`·`check`에는 포함되지 않는다.
- 다중 인스턴스: realtime 통합 테스트는 같은 Redis를 사용하는 컨텍스트 두 개에서 순번·입장 락·좌석 push·`Last-Event-ID` 재연결을 검증한다. E2E에서는 Gateway가 realtime 한 인스턴스를 가리키고 두 번째에는 직접 연결한다. 부하 분산은 M6의 k8s Service에서 한다.
- 부하 테스트: 주 도구는 Gatling 하네스(`loadtest-gatling` 모듈)이고 k6는 보조다. 두 도구 모두 Gateway(18000)를 직접 호출한다. k6는 xk6-sse 빌드를 쓴다. k6 시나리오는 `queue-surge`(1만 명이 대기열 등록부터 예매 확정까지)와 `hot-seats`(1,000명이 앞줄 100석을 동시 선점)이고, `scripts/loadtest/run.sh --scenario <이름>`으로 실행한다. 결과는 `build/loadtest/runs/`에 저장하고 git에 넣지 않는다. Gatling 하네스(`loadtest-gatling` 모듈)는 hot-seats와 선착순 쿠폰 `coupon-drop`(1만 VU, 100장)을 측정하며 결과는 [coupon-drop.md](performance/m5.5/coupon-drop.md)에 있다. 기준 측정 결과는 [m5-baseline.md](performance/m5-baseline.md)에 있다. [ADR 0024](adr/0024-observability-and-load-test.md) 참고.
- `compose.observability.yaml`로 Prometheus(19090), Alertmanager(19093), Tempo(13200), Grafana(13001)를 띄운다. Prometheus는 settlement를 포함한 상시 Spring 앱의 `/actuator/prometheus`에서 Micrometer 지표를 수집한다. Micrometer Tracing의 span은 OTel 브리지와 HTTP OTLP를 거쳐 Tempo로 보낸다. `TRACING_EXPORT_ENABLED`(기본 `false`)와 `TRACING_SAMPLING_PROBABILITY`로 제어하며, Grafana에서 지표와 trace를 연결한다. [ADR 0024](adr/0024-observability-and-load-test.md)
- Prometheus의 운영 알림 규칙 일곱 개는 Alertmanager로 전달된다. 기본 수신 경로는 Alertmanager UI이며, `ALERTMANAGER_WEBHOOK_URL`을 설정하면 웹훅 전송을 추가한다. kafka-exporter는 Kafka 내부 리스너에서 컨슈머 그룹 lag와 DLT 오프셋을 읽는다. core·payment는 자기 DB의 미완료 이벤트를 수집하며, core·payment·settlement는 각자의 `batch` 스키마에서 최근 Job 실패 여부와 마지막 성공 시각을 노출한다. [ADR 0055](adr/0055-operational-alerting-and-async-flow-observability.md) · [관측 스택 런북](./runbook.md#8-관측-스택-띄우기와-부하-테스트-실행)
- Grafana는 운영용 `Ticketing Overview`(`ticketing-overview`), `Ticketing Load Test`(`ticketing-loadtest`), Gatling 전용 대시보드를 프로비저닝한다. 부하 측정의 읽기 전용 exporter가 러너의 수치 지표 파일을 Prometheus에 노출한다. 앱의 메트릭 태그에 요청 ID나 실행 ID를 추가하지 않는다. [Gatling 대시보드와 지표](./performance/gatling-hot-seats-dashboard.md)
- APM(선택): Scouter 에이전트를 `SCOUTER_AGENT_DIR`로 연결한다. WebFlux 앱(gateway·realtime)은 txid 전파를 Reactor 자동 컨텍스트 전파에 맡기는 패치 에이전트를 쓴다. [ADR 0027](adr/0027-scouter-reactive-txid-context-propagation.md) 참고.
- 성능 측정의 콜드: 앱을 새로 기동하고 외부 워밍업 요청을 보내지 않는 상태다. readiness 전 앱 내부 예열은 허용하되 별도 계열로 기록한다. [ADR 0028](adr/0028-cold-definition-internal-warmup.md) 참고.

- 선택 가능한 내부 예열([ADR 0029](./adr/0029-layered-startup-warmup.md), [호출량 확대 ADR 0030](./adr/0030-startup-warmup-burst-volume.md)): core·gateway는 기본 비활성이며, 활성화하면 readiness 전 메모리 연산과 격리된 실제 예매 호출을 수행한다. core 직접 호출은 200회·기본 상한 30초, Gateway 실제 HTTP 경유는 15회 × 1,000건·동시 요청 상한 1,000·기본 전체 상한 120초다. 음수 회차·`booking:warmup:` 키와 DB 롤백으로 일반 예매·SSE와 격리한다. HTTP 예열은 실제 Gateway 라우트·`BookingController`·`hasRole('USER')` 인가를 거치며, core가 기동 시 만든 일회성 비밀 자격·전용 보안 체인·Gateway 헤더 제거로 예열 principal을 보호한다([ADR 0031](./adr/0031-warmup-through-real-booking-handler.md)). HTTP 예열은 한 회차 안에서 예매 생성(좌석 1~4장)·결제 요청·상세 조회를 실제 호출 비율로 섞고, 결제 요청은 core 안에서 격리된 롤백 경로로 처리한다. 롤백 전용 웹훅 처리와 부작용 없는 PG 거래 조회(GET) 예열은 payment 앱이 기동 때 자체로 수행한다. payment 앱의 예열은 기본 비활성이고 활성화하면 readiness 전에 제한 시간 동안 실행하며 실패해도 앱은 기동한다([ADR 0032](./adr/0032-warmup-traffic-mix.md), [payment 작성 지침](./rules/backend-payment.md)). 러너·E2E는 readiness를 기다린다.
