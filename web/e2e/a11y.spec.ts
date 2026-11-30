import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { registerMember, seed, seedQueuedSchedule } from './support/seed';

const password = 'test-password-123';
const viewports = [
  { name: '모바일', width: 390, height: 844 },
  { name: '데스크톱', width: 1440, height: 900 },
];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`,
    ),
    `axe 위반 ${page.url()}`,
  ).toEqual([]);
}

// 대기열·결제 화면은 흐름이 길거나 일시적이라 여기서는 제외한다.
for (const viewport of viewports) {
  test.describe(`접근성(axe) ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('비로그인 화면에 위반이 없다', async ({ page, request }) => {
      const show = await seed(request);
      for (const path of [
        '/',
        `/performances/${show.performanceId}`,
        '/login',
        '/signup',
      ]) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expectNoViolations(page);
      }
    });

    test('로그인 화면에 위반이 없다', async ({ browser, page, request }) => {
      const show = await seedQueuedSchedule(request, browser);
      const email = `a11y-${randomUUID()}@example.com`;
      await registerMember(request, { email, password, name: 'E2E 접근성' });
      await page.goto('/login');
      await page.getByLabel('이메일').fill(email);
      await page.getByLabel('비밀번호').fill(password);
      await page.getByRole('button', { name: '로그인' }).click();
      await expect(page.getByRole('button', { name: '계정 메뉴' })).toBeVisible(
        {
          timeout: 20_000,
        },
      );

      for (const path of ['/my', '/coupons']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expectNoViolations(page);
      }

      await page.goto(`/performances/${show.performanceId}`);
      await page.getByRole('link', { name: '예매하기' }).click();
      // E2E 스택은 입장이 빨라 대기열 화면이 잠깐만 보이므로 좌석 선택 화면만 검사한다.
      await expect(
        page.getByRole('heading', { name: '좌석 선택' }),
      ).toBeVisible({
        timeout: 45_000,
      });
      await expectNoViolations(page);
    });
  });
}
