import { expect, test } from '@playwright/test';
import {
  capture,
  expectNoConsoleErrors,
  gotoPerformance,
  gotoReady,
  newWatchedPage,
  accounts,
} from './support';

// 시각 비교 대상은 visual 옵션을 준 화면뿐이다. 마이페이지·주최자·관리자·좌석 상태·대기열은
// 누적 데이터나 시간에 따라 달라 제외한다(기준: capture/README.md).
test('비로그인 화면', async ({ browser }, testInfo) => {
  const { page, errors, context } = await newWatchedPage(browser, testInfo);
  try {
    await gotoReady(page, '/');
    const hero = page.locator('[data-hero], .catalog-hero');
    const heading = hero.getByRole('heading', { level: 1 });
    expect(await hero.evaluate((element) => element.clientWidth)).toBe(
      await page.evaluate(() => document.documentElement.clientWidth),
    );
    expect(
      await heading.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    const catalog = page.getByRole('region', { name: '공연 목록' });
    const grid = catalog.getByRole('list');
    const columns = testInfo.project.use.isMobile ? 2 : 4;
    expect(await grid.getByRole('listitem').count()).toBeGreaterThanOrEqual(
      columns,
    );
    expect(
      await grid.evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(' ').length,
      ),
    ).toBe(columns);
    const cardTitle = grid.getByRole('heading').first();
    await expect(cardTitle).toHaveCSS('-webkit-line-clamp', '2');
    await expect(cardTitle).toHaveCSS('overflow-wrap', 'anywhere');
    // 공연 수와 제목 줄 수에 따라 목록 높이가 달라 상단 소개 영역을 기준 이미지로 비교한다.
    await capture(page, testInfo, '01-home', {
      visual: {
        target: hero,
      },
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(heading).toHaveCSS('animation-name', 'none');
    await expect(hero.locator('img').first()).toHaveCSS(
      'animation-name',
      'none',
    );

    await gotoPerformance(page, '라스트 발레 나이트', 'CLASSICAL');
    await capture(page, testInfo, '02-performance');

    await gotoReady(page, '/login');
    await capture(page, testInfo, '03-login', { visual: {} });

    await gotoReady(page, '/signup');
    await capture(page, testInfo, '04-signup', { visual: {} });

    await page.goto('/login');
    await page.getByLabel('이메일').fill(accounts.user);
    await page.getByLabel('비밀번호').fill('wrong-password-000');
    await page.getByRole('button', { name: '로그인' }).click();
    // Next의 route announcer도 role=alert라서 폼 안의 오류로 좁힌다.
    await page.locator('form [role="alert"]').waitFor({ timeout: 15_000 });
    await capture(page, testInfo, '05-login-error', { visual: {} });

    // 틀린 비밀번호 응답(401)은 브라우저가 리소스 오류로 기록할 수 있어 별도로 걸러지지 않는다.
    expectNoConsoleErrors(errors);
  } finally {
    await context.close();
  }
});
