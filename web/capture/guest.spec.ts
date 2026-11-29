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
    // 시각 비교: 목록 카드는 공연 수·순서·제목 줄 수가 실행마다 달라 마스크 박스도 흔들리므로,
    // 상단 소개 영역만 비교한다. 카드 배치는 캡처 이미지로 눈으로 확인한다.
    await capture(page, testInfo, '01-home', {
      visual: {
        target: page.locator('.catalog-hero'),
      },
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.hero-line').first()).toHaveCSS(
      'animation-name',
      'none',
    );
    await expect(page.locator('.catalog-hero-image')).toHaveCSS(
      'animation-name',
      'none',
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });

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
