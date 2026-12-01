# 화면 캡처

주요 화면을 320×720, 390×844, 1440×900에서 캡처한다. 일부 화면은 `toHaveScreenshot`으로 이전 이미지와 비교한다.

## 실행

저장소 루트에서 시연 전용 스택을 시작한다. Compose 프로젝트명·브릿지·포트를 분리해 개발 및 E2E 데이터와 섞이지 않도록 한다.

```bash
COMPOSE_PROJECT_NAME=ticketing-ui-capture TICKETING_BRIDGE_NAME=br-ui-capture \
  E2E_APP_PORT_OFFSET=300 TICKETING_POSTGRES_PORT=25432 TICKETING_REDIS_PORT=26379 \
  TICKETING_KAFKA_PORT=29092 TICKETING_OBJECT_STORAGE_PORT=29010 \
  TICKETING_OBJECT_STORAGE_WEB_PORT=29011 ./scripts/e2e/run.sh --capture-stack
```

준비 메시지가 나오면 별도 터미널에서 캡처한다. 시연 스택 터미널의 Ctrl+C로 앱을 종료한다.

```bash
cd web
CAPTURE_BASE_URL=http://localhost:13300 CAPTURE_QUEUE=1 pnpm capture
```

`--project compact|mobile|desktop` 중 하나를 지정하면 해당 폭만 확인한다. `CAPTURE_BASE_URL`을 지정하지 않으면 `web/.env.local`의 `WEB_ORIGIN`을 사용한다. 대기열은 캡처 스택에서 `CAPTURE_QUEUE=1`로 확인한다. 폭마다 별도 시드 회차를 사용한다. 입장 토큰이 유효한 동안 같은 폭을 다시 실행할 때는 `CAPTURE_QUEUE_SHOW=1` 또는 `2`로 다른 시연 공연을 고른다. 예매는 시드 공연 «라스트 발레 나이트»의 첫 여유 회차에서 VIP석 두 개를 사용한다.

## 출력

저장소 루트 `build/ui-capture/<project>/<NN-name>.png`에 이미지, 같은 위치의 JSON에 가로 넘침, h1, 폰트·조작 대상 크기, 이미지, LCP와 axe 결과를 저장한다. 가로 넘침, h1 오류, 깨진 이미지, axe 위반이나 브라우저 콘솔 오류는 실패로 기록한다. LCP는 현재 문서의 최초 탐색에 대한 값이다. 같은 문서에서 열리는 메뉴나 예매 단계는 그 문서의 값을 공유한다.

## CI

PR의 `.github/workflows/ci.yml`에서 `web E2E` 잡과 `화면 캡처` 잡은 별도 러너에서 병렬로 실행되고, 각자 스택을 띄운다. 이미지와 측정 결과는 실행 페이지의 `ui-capture` artifact에 올라간다.

## 시각 회귀 비교와 기준 이미지

- 390px·1440px의 기준 이미지는 CI(ubuntu-latest)에서 만든 것만 커밋한다. 320px는 이미지 캡처와 측정을 한다. 위치는 `web/capture/__screenshots__/<project>/`이다.
- 로컬은 `VISUAL=1`을 지정하지 않으면 비교하지 않는다. 로컬에서 만든 이미지는 폰트·렌더링이 달라 커밋하지 않는다(`VISUAL=1 pnpm capture --update-snapshots`로 만들었다면 지운다).
- CI는 `VISUAL=1`로 캡처하고, 비교가 실패하면 같은 스택에서 새 기준을 만들어 artifact `visual-baseline`으로 올린다(워크플로는 push하지 않는다). 실패 diff는 `ui-capture-logs`의 `web/test-results/`에 있다.

### 기준 갱신 절차

1. 시각이 바뀐 PR에서 CI가 실패한다.
2. `gh run download <run-id> -n visual-baseline -D web/capture/__screenshots__`
3. 바뀐 이미지를 눈으로 확인한다(의도한 변경만 있어야 한다).
4. 이미지를 커밋한다.

### 대상과 제외

- 비교: 03-login, 04-signup, 05-login-error, 11-header-menu(모바일, 시트 요소만), 01-home(머리글 영역만), 13-payment.
- 13-payment는 시연 공연과 좌석 등급을 고정해 공연 제목의 줄 수와 결제 금액의 너비를 일정하게 유지한다. 공연 머리글, 남은 시간, 선택한 좌석, 결제 금액은 `mask`로 가린다.
- 02-performance는 비교에서 뺐다. 마스크로 가리면 남는 것이 가격표뿐인데 CI에서 비교 실행과 기준 생성 실행의 페이지 높이가 달라지는 현상(원인 미확인)이 있었다. 캡처 이미지로 눈으로 확인한다. 상세 화면의 시각 회귀가 필요하면 고정 데이터를 쓰는 별도 시드를 먼저 정한다.
- 01-home은 공연 수·순서·제목 줄 수가 실행마다 달라 카드 영역을 비교하지 않고 상단 소개 영역만 `target`으로 비교한다. 11-header-menu도 시트 뒤 배경이 목록이라 시트 요소만 비교한다. 화면 길이가 가변인 화면은 `fullPage: false`나 `target`으로 좁힌다.
- 제외: 마이페이지·쿠폰·예매 완료, 주최자·관리자, 좌석 상태(12-seats), 대기열. 예매·좌석이 반복할수록 쌓이거나 시간·계정에 따라 달라서다.
