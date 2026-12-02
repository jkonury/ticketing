import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { registerMember, seed, seedQueuedSchedule } from './support/seed';
import { attachJwtGuard } from './support/jwt-guard';

const password = 'test-password-123';

async function login(page: Page, email: string, pass: string) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(pass);
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.getByRole('button', { name: '계정 메뉴' })).toBeVisible();
}

async function signupAndLogin(page: Page) {
  const email = `viewer-${randomUUID()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('이름').fill('E2E 관객');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(password);
  await page.getByRole('button', { name: '가입', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page, email, password);
}

test('브라우저 예매와 좌석 전파 및 JWT 비노출', async ({
  browser,
  request,
}) => {
  const show = await seedQueuedSchedule(request, browser);
  const buyerContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const organizerContext = await browser.newContext();
  const buyerGuard = await attachJwtGuard(buyerContext);
  const viewerGuard = await attachJwtGuard(viewerContext);
  const organizerGuard = await attachJwtGuard(organizerContext);
  const buyer = await buyerContext.newPage();
  const viewer = await viewerContext.newPage();
  const organizer = await organizerContext.newPage();
  try {
    await signupAndLogin(viewer);
    await signupAndLogin(buyer);
    await viewer.goto(`/performances/${show.performanceId}`);
    await viewer.getByRole('link', { name: '예매하기' }).click();
    await expect(
      viewer.getByRole('heading', { name: '좌석 선택' }),
    ).toBeVisible({ timeout: 45_000 });
    const seat1 = 'A구역 1열 1번, A석';
    const seat2 = 'A구역 1열 2번, A석';
    await expect(
      viewer.getByRole('button', { name: new RegExp(`${seat1}.*, 선택 가능`) }),
    ).toBeEnabled();

    await buyer.goto('/');
    await expect
      .poll(
        async () => {
          // 추천 Hero에 오른 공연은 목록에서 빠지고, 현재 슬라이드일 때만 링크가 보인다.
          const rail = buyer.getByRole('button', {
            name: `${show.title} 보기`,
          });
          if (await rail.count()) await rail.click();
          if (await buyer.getByRole('link', { name: show.title }).count())
            return true;
          await buyer.reload();
          return false;
        },
        { timeout: 45_000, intervals: [1000, 3000, 5000] },
      )
      .toBe(true);
    await buyer.getByRole('link', { name: show.title }).click();
    await expect(buyer.getByText(/잔여 \d+ \/ 8석/)).toBeVisible();
    await buyer.getByRole('link', { name: '예매하기' }).click();
    await expect(buyer.getByRole('heading', { name: '좌석 선택' })).toBeVisible(
      { timeout: 45_000 },
    );
    await buyer
      .getByRole('button', { name: new RegExp(`${seat1}.*, 선택 가능`) })
      .click();
    await buyer
      .getByRole('button', { name: new RegExp(`${seat2}.*, 선택 가능`) })
      .click();
    await buyer.getByRole('button', { name: '2석 예매하기' }).click();
    await expect(buyer).toHaveURL(/\/bookings\/\d+\/payment$/);
    await expect(
      buyer.getByRole('heading', { name: '결제', exact: true }),
    ).toBeVisible();
    await expect(
      viewer.getByRole('button', {
        name: new RegExp(`${seat1}.*, (선점됨|판매됨)`),
      }),
    ).toBeDisabled();
    await expect(
      viewer.getByRole('button', {
        name: new RegExp(`${seat2}.*, (선점됨|판매됨)`),
      }),
    ).toBeDisabled();
    const otherMember = await viewerContext.request.get(buyer.url());
    expect(otherMember.status()).toBe(404);
    await buyer.getByRole('button', { name: '결제하기' }).click();
    await expect(buyer.getByRole('heading', { name: '예매 완료' })).toBeVisible(
      { timeout: 45_000 },
    );
    await buyer.getByRole('link', { name: '내 예매', exact: true }).click();
    const row = buyer.getByRole('listitem').filter({ hasText: show.title });
    await expect(row).toContainText('예매 확정');
    await expect(row).toContainText('결제 완료');
    await buyer.goto(`/performances/${show.performanceId}`);
    await expect(
      buyer.getByText('예매 내역 있음', { exact: false }),
    ).toBeVisible();

    await login(organizer, show.organizer.email, show.organizer.password);
    await organizer.goto('/organizer');
    await expect(
      organizer.getByRole('group').filter({ hasText: show.title }),
    ).toContainText('2 / 8');
    await buyerGuard.assertClean();
    await viewerGuard.assertClean();
    await organizerGuard.assertClean();
  } finally {
    await buyerContext.close();
    await viewerContext.close();
    await organizerContext.close();
  }
});

test('대기열 적용 기간이 없으면 바로 좌석을 선택해 예매를 확정한다', async ({
  page,
  request,
}) => {
  const show = await seed(request);
  const email = `direct-buyer-${randomUUID()}@example.com`;
  await registerMember(request, { email, password, name: 'E2E 관객' });
  await login(page, email, password);

  await page.goto(`/performances/${show.performanceId}`);
  const [entry] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/queues/${show.scheduleId}/entries` &&
        response.request().method() === 'POST',
    ),
    page.getByRole('link', { name: '예매하기' }).click(),
  ]);
  expect(entry.ok()).toBe(true);
  expect(await entry.json()).toMatchObject({ status: 'NOT_REQUIRED' });
  await expect(page.getByRole('heading', { name: '좌석 선택' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '대기열' })).toHaveCount(0);

  await page
    .getByRole('button', { name: /A구역 1열 1번, A석 .*, 선택 가능/ })
    .click();
  const [booking] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/bookings' &&
        response.request().method() === 'POST',
    ),
    page.getByRole('button', { name: '1석 예매하기' }).click(),
  ]);
  expect(booking.ok()).toBe(true);
  expect(booking.request().postDataJSON()).not.toHaveProperty('admissionToken');
  await expect(page).toHaveURL(/\/bookings\/\d+\/payment$/);
  await page.getByRole('button', { name: '결제하기' }).click();
  await expect(page.getByRole('heading', { name: '예매 완료' })).toBeVisible({
    timeout: 45_000,
  });
});

test('마이페이지에서 같은 예매의 결제를 재개해 확정한다', async ({
  page,
  request,
}) => {
  const show = await seed(request);
  await signupAndLogin(page);
  await page.goto(`/performances/${show.performanceId}`);
  await page.getByRole('link', { name: '예매하기' }).click();
  await expect(page.getByRole('heading', { name: '좌석 선택' })).toBeVisible({
    timeout: 45_000,
  });
  await page
    .getByRole('button', { name: /A구역 1열 1번, A석 .*, 선택 가능/ })
    .click();
  await page.getByRole('button', { name: '1석 예매하기' }).click();
  await expect(page).toHaveURL(/\/bookings\/\d+\/payment$/);
  await expect(
    page.getByRole('heading', { name: '결제', exact: true }),
  ).toBeVisible();
  const paymentUrl = page.url();

  await page.goto('/my');
  const row = page.getByRole('listitem').filter({ hasText: show.title });
  await expect(row).toContainText(/\d{2}:\d{2}까지 결제할 수 있어요/);
  await row.getByRole('link', { name: '결제하기' }).click();
  await expect(page).toHaveURL(paymentUrl);
  await expect(
    page.getByRole('progressbar', { name: '남은 선점 시간' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '결제하기' }).click();
  await expect(page.getByRole('heading', { name: '예매 완료' })).toBeVisible({
    timeout: 45_000,
  });
});
