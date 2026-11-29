import { expect, test, type Page } from '@playwright/test';
import {
  accounts,
  capture,
  expectNoConsoleErrors,
  gotoPerformance,
  login,
  newWatchedPage,
} from './support';

// 캡처 스택 또는 --slow-queue로 띄운 스택에서 실행한다.
test.skip(process.env.CAPTURE_QUEUE !== '1', 'CAPTURE_QUEUE=1일 때만 실행');

// 폭마다 별도 회차를 써서 앞선 캡처에서 받은 입장 토큰과 겹치지 않게 한다.
async function queueScheduleHref(page: Page, project: string): Promise<string> {
  const shows = [
    { title: '달빛 아래 우체국', genre: 'MUSICAL' },
    { title: '오후의 재즈 살롱', genre: 'CONCERT' },
    { title: '두 개의 문', genre: 'PLAY' },
  ];
  const show = shows[Number(process.env.CAPTURE_QUEUE_SHOW ?? 0)];
  if (!show) throw new Error('CAPTURE_QUEUE_SHOW는 0, 1, 2 중 하나여야 해요');
  await gotoPerformance(page, show.title, show.genre);
  const href = await page
    .locator('a[href^="/booking/"]')
    .nth(['compact', 'mobile', 'desktop'].indexOf(project))
    .getAttribute('href');
  if (!href) throw new Error('시연 대기열 회차를 찾을 수 없어요');
  return href;
}

// 이전 실행의 대기 항목이 남아 있으면 순번이 어긋나므로 진입 전에 지운다.
async function leaveQueue(page: Page, href: string) {
  const scheduleId = href.split('/').pop();
  await page.evaluate(
    (id) => fetch(`/api/queues/${id}/entries/me`, { method: 'DELETE' }),
    scheduleId,
  );
}

test('대기 순번 화면', async ({ browser }, testInfo) => {
  const main = await newWatchedPage(browser, testInfo);
  const others = [];
  try {
    await login(main.page, accounts.user);
    const href = await queueScheduleHref(main.page, testInfo.project.name);
    // 같은 회차 대기열에 먼저 2명을 넣는다. 1명씩 로그인하는 사이 앞사람이 입장해 버리므로 로그인을 모두 끝낸 뒤 한꺼번에 들어간다.
    for (const email of [accounts.organizer, accounts.admin]) {
      const other = await newWatchedPage(browser, testInfo);
      others.push(other);
      await login(other.page, email);
    }
    await Promise.all(
      others.map(async (other) => {
        await leaveQueue(other.page, href);
        await Promise.all([
          other.page.waitForResponse(
            (response) =>
              response.request().method() === 'POST' &&
              response
                .url()
                .endsWith(`/queues/${href.split('/').at(-1)}/entries`) &&
              response.ok(),
          ),
          other.page.goto(href),
        ]);
      }),
    );
    await leaveQueue(main.page, href);
    await main.page.goto(href);
    await expect(main.page.getByText('내 대기 순번')).toBeVisible({
      timeout: 30_000,
    });
    await expect(main.page.getByText('연결됨', { exact: true })).toBeVisible();
    await capture(main.page, testInfo, '20-queue');
    expectNoConsoleErrors(main.errors);
  } finally {
    for (const o of others) await o.context.close();
    await main.context.close();
  }
});
