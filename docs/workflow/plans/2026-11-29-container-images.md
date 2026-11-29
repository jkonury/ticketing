---
status: approved
approved_at: 2026-11-29T13:23:51+09:00
---

# 컨테이너 이미지 빌드

## 목표와 근거

로드맵 [M6 본작업](../../roadmap.md#본-작업)의 "컨테이너 이미지 빌드" 항목이고, [M6 계획](../../plans/m6-msa.md)의 6단계(앱별 이미지 빌드)다. 7단계 k8s 매니페스트가 이 이미지를 쓴다. 결정은 [ADR 0056](../../adr/0056-container-images-per-module.md)에 기록한다.

끝났을 때 관찰할 결과:

- JVM 앱 9개(`core`, `core-batch`, `payment`, `payment-batch`, `settlement`, `settlement-batch`, `realtime`, `gateway`, `fake-pg`)와 `web` 이미지가 스크립트 한 번으로 빌드된다.
- `compose.apps.yaml`을 `compose.yaml` 위에 얹으면 상시 앱 7개(core, payment, settlement, realtime, gateway, fake-pg, web)가 healthy가 되고, Gateway를 거친 공개 API가 응답한다.
- Batch 3종 이미지는 일회성 컨테이너로 한 번씩 실행해 `COMPLETED`로 끝난다.
- PR CI에서 이미지 빌드가 검증된다. 레지스트리 푸시는 하지 않는다.

## 합의된 결정

- JVM 앱은 `docker/jvm.Dockerfile` 하나를 `MODULE` build arg로 모듈별로 빌드한다. 호스트(CI)에서 `bootJar`를 만들고, Dockerfile은 jar를 레이어 추출해 JRE 25 이미지에 복사한다. 이미지 안에서 Gradle을 돌리지 않는다.
- `web`은 이번 항목에 포함한다. Next.js `output: 'standalone'`을 쓰는 `docker/web.Dockerfile`로 빌드한다.
- Compose 통합은 `compose.yaml`(인프라 전용)을 그대로 두고 `compose.apps.yaml` 오버레이를 추가한다. 앱 이미지 기반 전체 E2E 전환은 하지 않는다. 전체 E2E는 기존대로 PR CI의 jar 기반 E2E가 맡는다.
- CI에는 이미지 빌드 검증만 넣는다. 푸시와 태그 정책은 k8s 단계에서 정한다.

## 범위

- 포함: `docker/`(Dockerfile 2개), `.dockerignore`, `scripts/image/`(빌드·스모크·정적 검사), `compose.apps.yaml`, `web/next.config.ts`의 standalone 출력, `verify-changed.sh` 분기, CI 잡, ADR 0056, 아키텍처·런북·M6 계획·로드맵 갱신.
- 범위 밖: 레지스트리 푸시와 태그 정책, k8s 매니페스트, HPA, 이미지 기반 전체 E2E, Scouter 에이전트 이미지 포함(개발 전용 도구), 앱 코드·HTTP API·Kafka 계약 변경, 이미지 취약점 스캔, GraalVM native.
- 앱 설정은 바꾸지 않는다. 컨테이너 안 접속 정보는 기존 환경 변수(`POSTGRES_HOST`, `REDIS_HOST`, `KAFKA_HOST`, `TICKETING_*_PORT`, `CORE_URI` 등)를 Compose에서 덮어써서 맞춘다.

## task

### T1. JVM 앱 이미지

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: `docker/jvm.Dockerfile`, `.dockerignore`, `scripts/image/build.sh`. Dockerfile은 `ARG MODULE`로 `${MODULE}/build/libs/${MODULE}.jar`를 받아 `java -Djarmode=tools -jar ... extract --layers`로 레이어를 나눠 복사한다(Spring Boot 4.1 기준 사용법은 공식 문서로 확인한다). 베이스는 `eclipse-temurin:25-jre-alpine` 계열에서 태그와 다이제스트를 확인해 고정한다(Compose의 다른 이미지처럼 고정). 비루트 사용자로 실행하고 `ENTRYPOINT`는 `java -jar`(JVM 옵션은 `JAVA_TOOL_OPTIONS`로 주입)다. 포트는 모듈별로 `EXPOSE`하지 않고 앱 설정을 따른다. `.dockerignore`는 컨텍스트를 `*/build/libs/*.jar`와 필요한 파일로 좁히고 `.env`·`.git`·`node_modules`를 제외해 비밀 값이 이미지에 들어가지 않게 한다. `build.sh [모듈...]`은 `./gradlew :<모듈>:bootJar`를 순차 실행하고(`scripts/agent/test/gradle-lock.sh` 사용 여부는 선례를 따른다) 이미지를 `ticketing/<모듈>:local`로 태그한다. 인자가 없으면 JVM 앱 9개와 web 전체를 대상으로 한다(web은 T2 이후 포함).
- 테스트 경계와 선례: 이미지의 실행 계약(비루트, JRE 25, 레이어 구조, 비밀 파일 없음)이 경계다. 단위 테스트 대상이 아니므로 AC의 명령 결과로 확인한다. 스크립트 선례는 `scripts/e2e/run.sh`다.
- AC:

  ```bash
  ./scripts/image/build.sh core core-batch payment payment-batch settlement settlement-batch realtime gateway fake-pg
  docker image ls 'ticketing/*' --format '{{.Repository}}:{{.Tag}}'   # 기대: 9개 모두 존재
  docker run --rm --entrypoint java ticketing/core:local -version      # 기대: 25로 시작
  docker run --rm --entrypoint id ticketing/core:local                 # 기대: uid가 0이 아님
  docker run --rm --entrypoint sh ticketing/core:local -c 'find / -name ".env*" -not -path "/proc/*" 2>/dev/null | wc -l'  # 기대: 0
  ```

### T2. web 이미지

- [x] 완료
- Blocked by: 없음
- 변경 범위와 제약: `web/next.config.ts`에 `output: 'standalone'`을 추가하고 `docker/web.Dockerfile`을 쓴다. Node는 CI와 같은 24, pnpm은 `web/package.json`의 `packageManager`를 따른다(`corepack`). 멀티 스테이지로 의존성 설치 → `pnpm run build` → `.next/standalone`과 `.next/static`, `public`만 복사한다. 비루트로 `node server.js`를 13000 포트에서 실행한다. 런타임 값(`GATEWAY_URL`, `GATEWAY_PUBLIC_URL`, `REDIS_URL`, `WEB_ORIGIN`, `TICKETING_INGRESS_PROOF`, `SESSION_COOKIE_SECURE`)은 이미지에 넣지 않고 실행 시 환경 변수로 받는다. 빌드 중 필요한 값이 있으면 CI의 더미 값 수준으로만 쓴다. `build.sh web`이 `ticketing/web:local`을 만든다. standalone 전환으로 dev(`pnpm dev`)와 `next start` 동작이 달라지지 않는지 확인한다.
- 테스트 경계와 선례: web 기존 검사(lint, typecheck, vitest, build)와 컨테이너의 HTTP 응답이 경계다. 선례는 CI `web` 잡이다.
- 구현 기록: Next.js 16.4.6은 standalone 설정으로 `next start`를 실행하면 경고한다. Docker 빌드에서만 `TICKETING_WEB_STANDALONE=1`로 standalone 출력을 켠다.
- AC:

  ```bash
  ./scripts/agent/test/web-check.sh --build
  ./scripts/image/build.sh web
  docker run -d --rm --name ticketing-web-t2 -p 127.0.0.1:13999:13000 -e WEB_ORIGIN=http://localhost:13999 ticketing/web:local
  curl -fsS --retry 10 --retry-all-errors --retry-delay 1 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:13999/   # 기대: 200 (Gateway 없이 뜨는 첫 화면)
  docker rm -f ticketing-web-t2
  ```

### T3. compose 앱 오버레이와 스모크

- [x] 완료
- Blocked by: T1, T2
- 변경 범위와 제약: `compose.apps.yaml`에 상시 앱 7개를 `image: ticketing/<모듈>:local`(`pull_policy: never`)로 둔다. 같은 파일에 Batch 3종을 `profiles: ["batch"]`로 두어 `docker compose run --rm`으로만 실행한다. 컨테이너 안 접속은 환경 변수로 덮어쓴다: `POSTGRES_HOST=postgres`와 `TICKETING_POSTGRES_PORT=5432`, `REDIS_HOST=redis`와 `TICKETING_REDIS_PORT=6379`, `KAFKA_HOST=kafka`와 `TICKETING_KAFKA_PORT=29092`(내부 리스너). Gateway의 `CORE_URI`·`REALTIME_URI`·`PAYMENT_URI`·`SETTLEMENT_URI`, payment의 `FAKE_PG_BASE_URL`, fake-pg의 `FAKE_PG_WEBHOOK_URL`·`FAKE_PG_WEBHOOK_SECRET`, core의 포스터 저장소 접속, web의 `GATEWAY_URL`·`REDIS_URL`도 서비스 이름으로 맞춘다. 비밀 값은 `.env`에서 읽는다(`env_file` 또는 변수 치환, 이미지에 넣지 않는다). 각 서비스는 `/actuator/health/readiness`(web은 T2에서 확인한 경로)로 healthcheck를 두고 `depends_on: condition: service_healthy`로 기동 순서를 건다. `scripts/image/smoke.sh`는 `.env` 존재를 확인한 뒤 빌드된 이미지로 `up -d --wait`, Gateway를 거친 공개 조회 API 응답 확인, Batch 3종을 일회성으로 실행해 종료 코드 0과 각 DB `batch.batch_job_execution`의 `COMPLETED` 확인, `down`까지 한다. 실패하면 앱 로그를 출력하고 비정상 종료한다. 기존 스택과 포트가 충돌하지 않도록 `COMPOSE_PROJECT_NAME`을 따로 쓰고 호스트 포트는 필요한 것(Gateway, web)만 기본 포트와 다르게 연다.
- 테스트 경계와 선례: Compose 스택의 HTTP 경계(Gateway)와 Batch 종료 코드·DB 기록이 경계다. 선례는 `scripts/e2e/run.sh`의 기동·확인 방식과 `docs/runbook.md`의 Batch 실행 절차다. 전체 E2E는 돌리지 않는다.
- 구현 기록: 오버레이는 인프라의 호스트 포트를 제거하고 Gateway와 web만 각각 28000, 23000에 공개한다. 스모크는 매번 별도 프로젝트와 브리지에서 실행하고 종료 시 해당 프로젝트의 임시 볼륨을 정리한다.
- AC:

  ```bash
  cp -n .env.example .env   # 이미 있으면 그대로 쓴다. change-me 비밀은 로컬 값으로 바꾼다
  docker compose -f compose.yaml -f compose.apps.yaml config -q
  ./scripts/image/smoke.sh   # 기대: 상시 앱 7개 healthy, Gateway 공개 조회 200, Batch 3종 COMPLETED, 종료 코드 0
  ```

### T4. 검사 연결과 CI

- [x] 완료
- Blocked by: T1, T2, T3
- 변경 범위와 제약: `scripts/image/check.sh`는 Docker 데몬 없이도 가능한 정적 검사다. `docker compose -f compose.yaml -f compose.apps.yaml config -q`, `docker buildx build --check`로 두 Dockerfile 린트, `bash -n scripts/image/*.sh`를 실행한다. `verify-changed.sh`에 `docker/*|compose.apps.yaml|scripts/image/*|.dockerignore` 변경 분기를 추가해 `check.sh`를 실행하게 하고(`observability` 분기 선례), `--dry-run`이 고른 검사에 나타나게 한다. CI에는 `images` 잡을 추가해 `./scripts/image/check.sh`와 `./scripts/image/build.sh`(전체)를 실행한다. 스모크는 CI에 넣지 않는다. 잡은 `backend`의 Gradle 설정과 캐시 방식을 따른다.
- 테스트 경계와 선례: `verify-changed.sh --dry-run`의 선택 결과와 CI 워크플로 문법이 경계다. 선례는 `observability` 분기와 잡, `scripts/observability/check.sh`다.
- 구현 기록: Shell·Compose 검사는 Docker 데몬 없이 실행된다. `docker buildx build --check`는 BuildKit 연결이 필요해 Docker에 연결 가능한 환경에서 실행한다.
- AC:

  ```bash
  ./scripts/image/check.sh
  touch docker/jvm.Dockerfile && ./scripts/agent/test/verify-changed.sh --dry-run   # 기대: scripts/image/check.sh가 선택 목록에 있다. 확인 후 touch는 되돌릴 필요 없다(내용 변경 없음)
  ./scripts/agent/test/verify-changed.sh
  ```

### T5. 문서와 ADR

- [x] 완료
- Blocked by: T3, T4
- 변경 범위와 제약: [ADR 템플릿](../../templates/adr.md)으로 `0056-container-images-per-module.md`를 쓰고 `docs/adr/README.md` 목록에 추가한다. ADR에는 검토한 대안(모듈별 Dockerfile 복제, Buildpacks `bootBuildImage`, Jib), 하나의 파라미터화 Dockerfile을 고른 이유, 호스트 빌드 jar 사용, 푸시 보류를 쓴다. `docs/architecture.md`에 이미지 구성과 Compose 오버레이를 반영하고, `docs/runbook.md`에 이미지 빌드·스모크·Batch 일회성 실행 절차를 추가한다. `docs/plans/m6-msa.md`의 "Dockerfile이 없다" 문구와 6단계를 현재 사실로 고치고 6단계를 완료로 표시한다. `docs/roadmap.md`의 "컨테이너 이미지 빌드"를 체크하고 이 계획을 링크한다. 설계와 달라진 점이 있으면 계획 본문도 고친다.
- 테스트 경계와 선례: 문서 검사(링크, 형식)가 경계다. 선례는 [ADR 0055](../../adr/0055-operational-alerting-and-async-flow-observability.md)와 같은 계열 계획의 문서 task다.
- AC:

  ```bash
  ./scripts/agent/docs/check-docs.sh
  ```

## 최종 검증

시작 SHA부터 HEAD까지 다음을 실행한다.

```bash
./scripts/agent/test/verify-changed.sh <시작 SHA>
./scripts/image/smoke.sh
```

- `verify-changed.sh`가 web 변경(`next.config.ts`)에 따라 `web-check.sh --build`를, 문서 변경에 따라 문서 검사를 함께 고른다. 앱 코드는 바꾸지 않으므로 JVM 전체 테스트는 필요 없다. 선택 결과가 부족하면 계획에 추가한다.
- `smoke.sh`는 Docker와 `.env`가 필요한 로컬 최종 확인이다. 로컬 전체 E2E는 요청이 없으므로 실행하지 않는다.
- PR CI에서 `images` 잡(이미지 빌드)과 기존 backend E2E가 통과하는지 확인한다. `next.config.ts` 변경은 `web` 잡의 `pnpm run build`로도 확인된다.
