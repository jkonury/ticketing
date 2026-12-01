# 백엔드 테스트 지침

기본 테스트·검사 명령은 [AGENTS.md 6절](../../AGENTS.md#6-테스트와-검사), E2E·부하 테스트·CI 실행 조건은 이 문서의 [E2E·부하·CI 실행](#e2e부하ci-실행)을 따른다.

## 테스트 종류

- 도메인: 프레임워크 없는 순수 단위 테스트. 상태 전이의 허용·금지 경로를 모두 다룬다.
- 유스케이스: 출력 포트를 가짜 구현(fake)으로 대체한다. mock 남용을 피한다.
- 어댑터와 통합: 테스트가 사용하는 PostgreSQL·Redis·Kafka는 Testcontainers로 검증한다. H2나 embedded Redis를 쓰지 않는다.
- 코어 모듈: `@ApplicationModuleTest`, 이벤트 발행은 `Scenario` / `PublishedEvents`로 검증한다.
- 동시성: 경쟁 요청을 실제로 병렬 실행하고 대상 불변식을 단언한다. 같은 좌석의 확정 경쟁에서는 "성공 1건, DB 확정 1건"을 단언한다.

## 공통 작성 규칙

- 테스트는 given(준비), when(실행), then(검증) 사이에 빈 줄을 둔다. `// given` 같은 주석은 달지 않는다.
- 시간 의존 로직은 `Clock`을 고정해 테스트한다. `Thread.sleep`으로 기다리지 않는다.
- 테스트 이름은 한국어 백틱 문장으로 쓴다 (``fun `만료된 예매는 확정할 수 없다`()``).
- 코루틴 테스트는 `runTest`를 쓴다.
- 단언은 AssertJ로 통일한다 (`assertThat`, `assertThatThrownBy`). JUnit `Assertions`와 섞지 않는다.
- 같은 객체 생성 코드를 두 테스트 클래스 이상이 쓰면 대상 패키지의 `object XxxFixture`로 모은다. 선택 값은 기본 인자로 받는다 (`createBooking(status = ...)`). 한 클래스에서만 쓰면 `private fun` 헬퍼로 둔다.
- 특정 상태의 객체는 도메인 메서드를 호출해 만든다 (`createPending().apply { confirm() }`). 리플렉션이나 랜덤 객체 생성으로 도메인 상태를 주입하면 불변식을 우회하므로 쓰지 않는다. 리플렉션은 영속 후에만 생기는 `id`가 필요할 때로 한정한다.
- 테스트 클래스의 공용 상태가 Spring 빈이 아니면 `private lateinit var` + `@BeforeEach`를 쓸 수 있다. JUnit은 테스트마다 인스턴스를 새로 만든다.
- 엔티티의 컬렉션 불변성, `@field:` 검증 동작처럼 Kotlin 특성에서 오는 규칙은 회귀 방지 테스트를 한 번씩 둔다.

## Spring 테스트 의존성 주입

- Spring 빈은 생성자의 `private val`로 주입한다. 하위 테스트가 사용하는 공통 베이스의 의존성은 필요한 가시성으로 선언하고, 구체 테스트의 생성자에서 전달한다. `@Autowired lateinit var` 필드 주입은 쓰지 않는다.
- Spring 생성자 주입을 사용하는 모듈의 테스트 리소스에 `junit-platform.properties`를 두고 `spring.test.constructor.autowire.mode=all`을 설정한다. 생성자마다 `@Autowired`를 반복하지 않는다.
- `ApplicationEvents`는 테스트 메서드 범위의 의존성이므로 필요한 테스트 메서드의 매개변수로 주입한다.
- `@MockitoBean` 필드는 Spring 빈 대체를 선언하므로 `lateinit var`를 유지할 수 있다. 일반 빈의 필드 주입과 구분한다.

## HTTP 테스트

- MVC HTTP 테스트(`core`, `payment`, `fake-pg`)는 `MockMvcTester`로 요청을 만들고 `assertThat(result).hasStatus(...)`·`bodyJson()`으로 검증한다. WebFlux HTTP 테스트(`realtime`, `gateway`)는 `WebTestClient`를 쓴다.
- `realtime`과 `gateway`의 통합 테스트는 각각 `RealtimeIntegrationTestSupport`와 `GatewayIntegrationTestSupport`를 재사용한다.

## core 통합 테스트

### Spring 컨텍스트 재사용

- 코어 통합 테스트는 `IntegrationTestSupport`를 상속하고 공통 애플리케이션 클래스·MockMvc·컨테이너 설정을 사용한다. 하위 테스트에 같은 `@SpringBootTest`·`@AutoConfigureMockMvc` 설정을 반복하지 않는다.
- 공통 테스트 설정은 명시적으로 재사용한다. 클래스별 `@Import`, 프로필, 테스트 프로퍼티, 빈 대체는 다른 컨텍스트를 만들 수 있으므로 테스트 동작에 필요한 경우에만 추가한다. Clock·Kafka 결제 대역·배치 실패 주입 같은 대체는 `CommonTestConfiguration`의 공용 가변 빈으로 두고 `IntegrationTestSupport`가 매 테스트 전에 초기화한다. 테스트가 필요한 시각·응답은 `@BeforeEach`에서 설정한다. `@MockitoBean`·클래스별 빈 대체는 공용 빈으로 표현할 수 없을 때만 쓴다. 시작 시 데이터를 넣는 seed 프로필은 격리를 유지한다.
- `@DirtiesContext`는 컨텍스트 자체를 복구할 수 없게 변경한 경우에만 쓴다. 테스트 데이터 정리를 대신하는 용도로 사용하지 않는다.
- 같은 컨텍스트의 테스트는 고유 식별자로 데이터를 구분하고(잡처럼 전역을 훑는 결과는 자기 데이터 기준으로 단언한다), 비동기 이벤트 처리가 끝난 뒤 검증한다. 공유 Clock·가짜 구현의 가변 상태는 각 테스트가 필요한 초기 상태로 설정한다.

### Kafka 결제 대역

core 테스트에서 결제 결과는 `KafkaPaymentStub`(`core/src/test/.../support/`, `CommonTestConfiguration` 공용 빈, 매 테스트 전 초기화)으로 만든다. 결제 결과 이벤트를 `ApplicationEventPublisher`로 직접 발행하지 않는다(core는 결과를 외부화하지 않아 Kafka로 나가지 않는다). 사용법은 클래스 KDoc을 본다.

### Testcontainers 재사용

`core`와 `payment`에 공통으로 적용한다. 두 모듈 모두 자기 `TestcontainersConfiguration`(test 소스, 패키지 `io.github.ticketing`)이 JVM 단위 싱글턴 컨테이너와 `DynamicPropertyRegistrar`를 제공한다. payment는 PostgreSQL·Kafka를 쓴다.

- 코어 PostgreSQL·Redis·Kafka 컨테이너는 `TestcontainersConfiguration`에서 사용하는 JVM 단위 싱글턴을 공유한다. 테스트 클래스나 컨텍스트마다 컨테이너를 새로 만들지 않는다.
- 공유 컨테이너의 수명은 Spring 빈·JUnit 테스트 클래스의 수명과 분리한다. `@Container`·`@Testcontainers`로 클래스 종료 시 정리하거나, Spring 컨테이너 빈의 종료 처리·`stop()`·`close()`로 공유 컨테이너를 중단하지 않는다. JVM 종료 후 정리는 Testcontainers의 Ryuk에 맡긴다.
- 접속 정보는 공통 `DynamicPropertyRegistrar`에서 등록한다. 서로 다른 컨텍스트는 PostgreSQL 데이터베이스, Redis DB 번호, Kafka 토픽 접두사를 따로 배정해 상태와 메시지를 격리한다.
- 재사용 범위는 같은 테스트 JVM이다. Gradle 실행 간 재사용을 위한 `withReuse(true)`나 개인 환경 설정을 기본 전제로 추가하지 않는다.
- 재사용 구성을 바꾸면 테스트 필터 없이 관련 테스트를 실행하고, 컨텍스트·컨테이너 기동 수와 스위트 시간을 비교한다. 측정 방법과 기존 결과는 [통합 테스트 재사용 개선](../test-performance.md)을 참고한다.

## 테스트 시간 관리

- 층위: 규칙·계산은 Spring 없는 단위 테스트로 검증한다. `@SpringBootTest`는 모듈 간 흐름·트랜잭션·DB 제약처럼 통합해야만 확인되는 것에만 쓴다. 웹이나 JPA 계층만 필요하면 슬라이스 테스트(`@WebMvcTest`, `@DataJpaTest`)를 먼저 고려한다.
- 컨텍스트 예산: 새 통합 테스트를 추가할 때 기존 컨텍스트를 재사용하는지 확인한다. 컨텍스트를 새로 만들어야 하면 이유를 PR·커밋에 남긴다. 컨텍스트 기동 수는 테스트 로그의 `Started ... in N seconds` 개수로 센다.
- 비동기 대기: Awaitility로 조건을 기다리고 `pollDelay`는 0, `pollInterval`은 짧게 둔다. 테스트 프로필에서는 재시도 backoff·폴링 주기·재발행 주기·Kafka 초기 리밸런스 지연을 짧게 둔다(값은 공식 문서로 확인). 재시도 시나리오는 실제 시간 경과 대신 짧은 설정값이나 직접 트리거로 검증한다.
- 병렬 실행: Spring 모듈의 테스트는 기본 2개 JVM으로 나눠 실행한다(`ticketing.spring-conventions`, `-Pticketing.test.forks=N`으로 조정). 포크마다 컨테이너를 따로 띄운다. 그래서 테스트는 위 격리 규칙(고유 식별자, 컨텍스트별 DB·Redis DB·토픽 접두사, `Clock` 주입)을 지켜야 하고, 전역 truncate·고정 ID·정적 가변 상태에 기대지 않는다. 공용 가변 빈(`MutableClock` 등)에 의존하는 값은 프로퍼티 초기화에서 만들지 않는다. `@BeforeEach`가 공용 빈을 초기화하기 전에 실행되기 때문이다. 이런 값은 테스트 안에서 만들거나 `by lazy`로 만든다.
- 테스트 JVM 힙: 모든 모듈의 테스트 JVM 최대 힙은 2GB다(`ticketing.kotlin-conventions`). Gradle 기본값 512MB에서는 캐시된 Spring 컨텍스트가 쌓여 Full GC가 반복됐다. 스위트가 갑자기 느려지면 `-Xlog:gc`로 Full GC 횟수를 먼저 확인한다.
- 테스트용 PostgreSQL은 내구성이 필요 없으므로 `fsync=off`, `synchronous_commit=off`, tmpfs 데이터 디렉터리 적용을 검토한다.
- 측정: 느린 테스트는 `build/test-results/**/TEST-*.xml`의 `time`으로 상위 클래스를 뽑아 확인한다. 통합 테스트 클래스가 몇 초를 넘거나 스위트가 눈에 띄게 늘면 `--profile`로 다시 측정한다. 측정 방법과 기존 결과는 [통합 테스트 재사용 개선](../test-performance.md)에 기록한다.

## 이벤트 계약

- `contract`의 `ContractEventSerializationTests`와 `core`의 `ContractEventPublicationSerializationTests`에서 JSON 골든 파일을 공유한다. 계약 이벤트 변경 시 기본 직렬화와 실제 Modulith `EventSerializer`의 호환성을 모두 검증한다. core는 결제 요청 2종의 외부화(`PaymentEventExternalizationTests`)와 결과 3종의 수신(Kafka 메시지 변환기)도 같은 골든으로 확인한다. [ADR 0042](../adr/0042-contract-module-keeps-packages-and-json-compat-rules.md)

## HTTP API 계약

- core·payment·settlement·realtime의 `OpenApiContractTests`는 통합 테스트 컨텍스트에서 `/v3/api-docs`를 호출해 `docs/api/openapi/`의 앱별 JSON과 비교한다.
- 계약을 변경했으면 `UPDATE_OPENAPI=1 ./scripts/agent/test/run-tests.sh :core:test :payment:test :settlement:test :realtime:test`로 스펙을 갱신한다. 이후 `pnpm --dir web run api:generate`로 BFF 코드를 생성한다.
- `./scripts/agent/test/verify-changed.sh`에서 백엔드 스펙과 web 생성물을 검증한다. web 생성물만 검사하려면 `pnpm --dir web run api:check`를 실행한다. [ADR 0047](../adr/0047-openapi-codegen-for-bff-boundary.md)

## E2E·부하·CI 실행

E2E·부하 테스트는 `build`·`check`에 포함되지 않는다. 다른 Gradle 작업과 동시에 실행하지 않는다.

- 로컬 core 결제 흐름에는 Compose Kafka(`127.0.0.1:19092`)와 payment 앱(18085)이 필요하다. 결제 결과는 payment 앱이 발행한다.
- 전체 E2E는 PR의 CI에서 검증한다. 로컬 백엔드·웹 E2E는 사용자가 명시적으로 요청한 경우에만 실행한다. 특정 백엔드 시나리오를 재현할 때는 `./scripts/e2e/run.sh [--keep] [--tests "패턴"] [--web | --saga-recovery]`의 `--tests`로 범위를 지정한다.
  - 사전 조건은 payment·settlement DB 설정과 JWT·웹훅 비밀 값이 들어 있는 `.env`, 실행 중인 Docker, 비어 있는 앱 포트다. 필요한 포트와 별도 Compose에서 실행하는 절차는 [런북](../runbook.md#6-테스트검증-실패-대응)을 따른다.
  - 프로세스는 fake-pg, core, payment, settlement, realtime-a/b, Gateway다. 매 실행마다 DB 준비 스크립트로 `payment_db`와 `settlement_db`를 준비한다. fake-pg 웹훅은 payment 앱을 직접 호출한다.
  - Batch E2E(`BatchBaselineE2eTests`)는 세 배치 JAR를 별도 프로세스로 실행한다. 미결제 정리는 core-batch와 core DB, 결제 대사는 payment-batch와 `payment_db`, 정산은 settlement-batch와 `settlement_db`를 사용한다. `BatchSupport`의 `BatchTarget`이 JAR와 DB를 지정한다.
  - 결제 경로 E2E(`PaymentFlowE2eTests`)는 같은 승인 웹훅 재전송의 멱등, 만료 후 승인 → 환불·좌석 반환(fake-pg 승인 보류로 "만료 시각 커밋 → 승인" 순서를 보장), Gateway의 웹훅 404를 검증한다. 웹훅 재전송은 `E2E_WEBHOOK_SECRET`(스크립트가 `.env`의 `FAKE_PG_WEBHOOK_SECRET`을 환경 변수로 전달)으로 서명해 payment 앱에 직접 보낸다.
  - `CouponFlowE2eTests`는 보류된 PG 거래를 실패로 끝낸 뒤 예매 취소와 쿠폰 복원, 좌석 재선점을 검증한다. `SagaRecoveryE2eTests`는 `--saga-recovery`에서만 실행되며 Kafka 중단 후 만료 예매의 환불과 payment 중단 중 접수한 확정 예매 취소의 환불을 검증한다. 로컬 장애 실행에는 Linux와 전용 Compose 프로젝트, 격리된 포트·볼륨이 필요하다. [격리 실행 절차](../runbook.md#6-테스트검증-실패-대응)
  - 스크립트가 실행마다 관리자(ADMIN) 계정을 가입시킨 뒤 DB에서 승격하고, `E2E_ADMIN_EMAIL`·`E2E_ADMIN_PASSWORD`로 전달한다. 앱 코드에는 E2E 전용 경로가 없다.
  - 로그는 `build/e2e/logs/`에 저장한다.
- 부하 테스트: 주 도구는 Gatling(`loadtest/gatling/README.md`)이고 `scripts/loadtest/run.sh`(k6)는 보조다. 새 측정과 비교 기준은 Gatling으로 만든다. 프로세스는 fake-pg, core, realtime, Gateway, payment(18085)이며 실행마다 `ensure-payment-db.sh`로 `payment_db`를 준비한다. 결과는 `build/loadtest/runs/`에 저장한다. 절차는 [부하 테스트 런북](../performance/loadtest-runbook.md)을 따른다.
- CI는 `main` 대상 PR을 열거나 다시 열 때, 커밋을 푸시할 때, 라벨을 붙일 때 실행된다. PR에서는 문서 검사를 항상 실행한다. 나머지 잡은 [CI 워크플로](../../.github/workflows/ci.yml)의 `changes` 잡을 기준으로 선택한다.
  - 백엔드 모듈, 빌드 설정, 이미지 구성, OpenAPI 계약 변경은 백엔드 검사와 이미지 빌드를 실행한다.
  - 백엔드 앱 코드와 공통 기동 설정 변경은 두 E2E 잡을 실행한다. 백엔드 E2E 테스트 변경은 백엔드 E2E를, 웹 변경은 웹 검사와 웹 E2E를, 시연 데이터 변경은 웹 E2E를 실행한다. OpenAPI 계약 변경은 웹 검사도 실행한다.
  - 관측성 설정과 검사 스크립트 변경은 관측성 잡을 실행한다.
  - PR에 `ci:full` 라벨이 있거나 워크플로 파일이 바뀌면 모든 잡이 실행 대상이 된다.
  - 실행 대상인 잡도 같은 입력으로 성공한 기록이 있으면 생략한다. 입력 해시는 `scripts/ci/job-inputs.sh`가 계산하고, 잡별로 확실히 무관한 경로만 제외한다. 성공한 PR 잡은 `ci-pass-<잡>-<해시>` artifact(보존 7일)를 남긴다. `changes` 잡이 `scripts/ci/verified.sh`로 이 저장소에서 실행된 기록만 조회한다.
    - 생략되는 경우는 라벨 변경, 변경 없는 push, 다른 영역만 고친 후속 push처럼 새 실행이 생길 때다.
    - 같은 실행의 "Re-run all jobs"는 GitHub가 이전 시도의 artifact를 지우므로 모두 다시 실행된다.
    - `ci:full` 라벨이 있으면 기록을 무시하고 실행한다. 외부 링크처럼 입력 밖의 변화를 다시 확인할 때 쓴다.
- `main`에 푸시되면 백엔드 검사와 이미지 빌드를 실행해 Gradle 캐시를 갱신한다. 이후 PR 실행에서 이 캐시를 읽는다.
- `backend E2E` 잡은 실행 ID와 시도 번호가 붙은 Compose 프로젝트에서 `./scripts/e2e/run.sh --saga-recovery`를 실행한다. 성공한 JUnit 결과는 artifact `backend-e2e-results`, 실패 로그와 결과는 `backend-e2e-logs`에서 확인한다. `web E2E` 잡은 `run.sh --web`으로 웹 E2E를 실행하고, 실패 로그는 `web-e2e-logs`에 남긴다. 이와 병렬로 `화면 캡처` 잡이 `run.sh --capture-stack --keep`으로 시연 스택을 띄워 `pnpm capture`의 결과를 artifact `ui-capture`로 남기고, 실패 로그는 `ui-capture-logs`에 남긴다. 부하 테스트는 별도로 실행한다.
