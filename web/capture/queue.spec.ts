import { expect, test, type Page } from '@playwright/test';
import { instantToSeoulLocal } from '../src/lib/datetime';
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

// 예매 패널은 선택한 회차의 링크 하나만 보여 주므로 날짜와 회차를 차례로 눌러 링크를 모은다.
async function bookingHrefs(page: Page) {
  const hrefs: string[] = [];
  const dates = page
    .getByRole('group', { name: '날짜 선택' })
    .getByRole('button');
  for (let d = 0; d < (await dates.count()); d += 1) {
    await dates.nth(d).click();
    const slots = page
      .getByRole('list', { name: '회차 선택' })
      .getByRole('button');
    for (let s = 0; s < (await slots.count()); s += 1) {
      await slots.nth(s).click();
      const href = await page
        .locator('a[href^="/booking/"]')
        .getAttribute('href')
        .catch(() => null);
      if (href && !hrefs.includes(href)) hrefs.push(href);
    }
  }
  return hrefs;
}

// 폭마다 별도 회차를 써서 앞선 캡처에서 받은 입장 토큰과 겹치지 않게 한다.
async function queueSchedule(page: Page, project: string) {
  const shows = [
    { title: '달빛 아래 우체국', genre: 'MUSICAL' },
    { title: '오후의 재즈 살롱', genre: 'CONCERT' },
    { title: '두 개의 문', genre: 'PLAY' },
  ];
  const show = shows[Number(process.env.CAPTURE_QUEUE_SHOW ?? 0)];
  if (!show) throw new Error('CAPTURE_QUEUE_SHOW는 0, 1, 2 중 하나여야 해요');
  await gotoPerformance(page, show.title, show.genre);
  const performanceId = new URL(page.url()).pathname.split('/').at(-1);
  const hrefs = await bookingHrefs(page);
  const href = hrefs[['compact', 'mobile', 'desktop'].indexOf(project)];
  const scheduleId = href?.split('/').at(-1);
  if (!performanceId || !href || !scheduleId)
    throw new Error('시연 대기열 회차를 찾을 수 없어요');
  return { href, performanceId, scheduleId };
}

async function setQueueWindow(
  admin: Page,
  { performanceId, scheduleId }: Awaited<ReturnType<typeof queueSchedule>>,
) {
  await admin.goto(`/admin/performances/${performanceId}/schedules`);
  const form = admin.locator('form').filter({
    has: admin.locator(`input[name="scheduleId"][value="${scheduleId}"]`),
  });
  const now = Date.now();
  await form
    .getByLabel('시작 시각')
    .fill(instantToSeoulLocal(new Date(now - 60_000).toISOString()));
  await form
    .getByLabel('종료 시각')
    .fill(instantToSeoulLocal(new Date(now + 3600_000).toISOString()));
  await form.getByRole('button', { name: '기간 저장' }).click();
  await expect(form.getByRole('status')).toHaveText(
    '대기열 적용 기간을 저장했어요.',
  );
}

// 이전 실행의 대기 항목이 남아 있으면 순번이 어긋나므로 진입 전에 지운다.
async function leaveQueue(page: Page, scheduleId: string) {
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
    const schedule = await queueSchedule(main.page, testInfo.project.name);
    const { href, scheduleId } = schedule;
    // 같은 회차 대기열에 먼저 2명을 넣는다. 1명씩 로그인하는 사이 앞사람이 입장해 버리므로 로그인을 모두 끝낸 뒤 한꺼번에 들어간다.
    for (const email of [accounts.organizer, accounts.admin]) {
      const other = await newWatchedPage(browser, testInfo);
      others.push(other);
      await login(other.page, email);
      if (email === accounts.admin) await setQueueWindow(other.page, schedule);
    }
    await leaveQueue(main.page, scheduleId);
    await Promise.all(
      others.map(async (other) => {
        await leaveQueue(other.page, scheduleId);
        await Promise.all([
          other.page.waitForResponse(
            (response) =>
              response.request().method() === 'POST' &&
              response.url().endsWith(`/queues/${scheduleId}/entries`) &&
              response.ok(),
          ),
          other.page.goto(href),
        ]);
      }),
    );
    await main.page.goto(href);
    await expect(main.page.getByText('내 대기 순번')).toBeVisible({
      timeout: 30_000,
    });
    await expect(main.page.getByText('연결됨', { exact: true })).toBeVisible();
    await expect(
      main.page
        .getByRole('list', { name: '예매 진행 단계' })
        .locator('[aria-current="step"]'),
    ).toHaveText('대기열');
    await capture(main.page, testInfo, '20-queue');
    expectNoConsoleErrors(main.errors);
  } finally {
    for (const o of others) await o.context.close();
    await main.context.close();
  }
});
