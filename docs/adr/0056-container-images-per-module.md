# ADR 0056: 앱별 컨테이너 이미지

- 상태: 합의
- 작성일: 2026-11-29
- 합의일: 2026-11-29
- 결정 주체: 컨테이너 이미지 빌드 실행 계획 승인
- 대체: 없음
- 대체됨·일부 변경: 없음
- 관련: [실행 계획](../workflow/plans/2026-11-29-container-images.md), [M6 계획](../plans/m6-msa.md), [설계](../architecture.md)

## 배경

M6에서 코어, 결제, 정산 등을 독립 앱으로 분리했다. 다음 단계에서 k8s Deployment와 CronJob을 구성하려면 배포 단위별로 빌드하고 실행할 수 있는 이미지가 필요하다. 로컬 Compose에서도 같은 이미지로 서비스 연결과 Batch 실행을 확인할 수 있어야 한다.

## 결정

1. JVM 앱은 모듈명을 인자로 받는 [공통 Dockerfile](../../docker/jvm.Dockerfile)을 사용한다. 호스트와 CI에서 Gradle로 `bootJar`를 만든 뒤 컨테이너 빌드에서 Spring Boot 레이어를 추출해 JRE 25 이미지에 복사한다. 동일한 레이어 구조와 실행 명령을 모든 JVM 앱에 적용한다.
2. web은 [별도 Dockerfile](../../docker/web.Dockerfile)에서 Node 24와 프로젝트가 고정한 pnpm으로 빌드한다. Docker 빌드에서 Next.js standalone 출력을 켜고 정적 파일과 함께 복사한다. JVM과 web 이미지는 모두 비루트 사용자로 실행한다. 접속 정보와 비밀 값은 실행 환경에서 주입한다.
3. [앱 오버레이](../../compose.apps.yaml)는 로컬 이미지로 상시 앱을 기동하고 Batch를 일회성으로 실행한다. 기존 PR CI의 전체 E2E는 JAR 기반 검증으로 유지한다.
4. PR CI는 Dockerfile 검사와 로컬 이미지 빌드를 실행한다. 레지스트리와 태그 정책은 k8s 단계에서 정한다.

## 검토한 대안

| 대안 | 채택하지 않은 이유 |
| --- | --- |
| JVM 모듈별 Dockerfile 복제 | JRE, 레이어 추출, 실행 명령과 사용자 설정이 같아 변경할 때마다 여러 파일을 맞춰야 한다 |
| Cloud Native Buildpacks (`bootBuildImage`) | 빌더와 런타임 이미지 조합이 추가로 필요하다. 현재는 이미 쓰는 `bootJar`와 고정한 JRE 베이스로 실행 구성을 표현할 수 있다 |
| Jib | Gradle 이미지 빌드 플러그인과 설정이 추가로 필요하다. 현재는 JVM과 web을 같은 Docker 빌드 도구로 검증할 수 있다 |

## 결과

- 얻는 것: [빌드 스크립트](../../scripts/image/build.sh) 하나로 배포 단위별 이미지를 만든다. 공통 런타임 설정을 한 곳에서 관리하며 변경이 없는 JAR 레이어는 다시 쓸 수 있다.
- 감수하는 것: JVM 이미지를 만들려면 호스트에 JDK 25와 Gradle 빌드 환경이 필요하다. jOOQ 코드 생성은 Docker를 쓴다. 베이스 이미지 다이제스트를 올릴 때 저장소에서 명시적으로 갱신한다.
- 바뀌는 문서·지침: [아키텍처](../architecture.md#컨테이너-이미지), [런북](../runbook.md#22-컨테이너-이미지로-기동), [M6 계획](../plans/m6-msa.md), [로드맵](../roadmap.md).

## 검증

PR의 `images` 잡에서 [정적 검사](../../scripts/image/check.sh)와 전체 이미지 빌드를 실행한다. [로컬 스모크](../../scripts/image/smoke.sh)는 상시 앱의 readiness, Gateway 공연 조회 응답, 세 Batch 프로세스의 종료 코드와 각 DB의 실행 결과를 확인한다.

## 변경 이력

- 2026-11-29: 작성 및 합의 기록.
