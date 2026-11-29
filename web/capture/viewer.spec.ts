import { expect, test, type Page } from '@playwright/test';
import {
  accounts,
  capture,
  expectNoConsoleErrors,
  gotoPerformance,
  gotoReady,
  login,
  newWatchedPage,
} from './support';

async function scheduleHrefs(page: Page): Promise<string[]> {
  await gotoPerformance(page, '라스트 발레 나이트', 'CLASSICAL');
  return page
    .locator('a[href^="/booking/"]')
    .evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).pathname),
    );
}

async function openSeats(page: Page) {
  const availableSeats = page.getByRole('button', {
    name: /, VIP석 .+, 선택 가능$/,
  });
  // 시각 비교에서는 공연 제목과 결제 금액이 차지하는 공간을 일정하게 유지한다.
  let ready = false;
  for (const href of await scheduleHrefs(page)) {
    await page.goto(href);
    const seatsHeading = page.getByRole('heading', { name: '좌석 선택' });
    if (
      !(await seatsHeading
        .waitFor({ timeout: 45_000 })
        .then(() => true)
        .catch(() => false))
    )
      continue;
    await availableSeats
      .first()
      .waitFor({ timeout: 15_000 })
      .catch(() => undefined);
    if ((await availableSeats.count()) >= 2) {
      ready = true;
      break;
    }
  }
  expect(ready, '선택 가능한 VIP석 2개').toBe(true);
  return availableSeats;
}

test('관람객 화면과 예매 흐름', async ({ browser }, testInfo) => {
  const { page, errors, context } = await newWatchedPage(browser, testInfo);
  const isMobile = testInfo.project.use.isMobile;
  try {
    await login(page, accounts.user);
    await gotoReady(page, '/');
    await capture(page, testInfo, '10-home-loggedin');

    if (isMobile) {
      await page.getByRole('button', { name: '메뉴 열기' }).click();
      await page.getByRole('dialog').waitFor();
      // 시트 뒤 배경은 공연 목록이라 가변이므로 시트 요소만 비교한다.
      await capture(page, testInfo, '11-header-menu', {
        visual: { target: page.getByRole('dialog') },
      });
      await page.keyboard.press('Escape');
    }

    const availableSeats = await openSeats(page);
    await availableSeats.nth(0).click();
    await availableSeats.nth(1).click();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(2);

    await page.getByRole('button', { name: '예매하기' }).click();
    await expect(
      page.getByRole('heading', { name: '결제', exact: true }),
    ).toBeVisible();
    // 쿠폰 패널은 마운트 후 목록을 불러오고, 불러오기 전에도 "없습니다"를 보여 준다.
    // 시드 관람객은 미사용 쿠폰이 있으므로 선택 상자가 뜰 때까지 기다린다.
    await expect(page.getByRole('button', { name: '쿠폰 적용' })).toBeVisible();
    // 시각 비교에서는 공연 머리글, 남은 시간, 선택한 좌석, 결제 금액을 가린다.
    await capture(page, testInfo, '13-payment', {
      visual: {
        mask: [
          page.locator('main h1:visible'),
          page.locator('main h1 + p:visible'),
          page.getByRole('region', { name: '남은 선점 시간' }),
          page.getByRole('region', { name: '선택한 좌석' }),
          page.getByTestId('payable-amount'),
        ],
      },
    });

    await page.getByRole('button', { name: '결제하기' }).click();
    await expect(page.getByRole('heading', { name: '예매 완료' })).toBeVisible({
      timeout: 45_000,
    });
    await capture(page, testInfo, '14-booking-done');
    const bookingId = await page
      .getByText('예매 번호', { exact: true })
      .locator('xpath=following-sibling::dd')
      .textContent();

    await gotoReady(page, '/my');
    await capture(page, testInfo, '15-my');

    const latest = page
      .getByRole('listitem')
      .filter({
        has: page.getByRole('heading', { name: '라스트 발레 나이트' }),
      })
      .first();
    await latest.getByRole('button', { name: '예매 취소' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await capture(page, testInfo, '17-cancel-confirm');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: '확인' })
      .click();
    await expect(latest.getByText('취소', { exact: true })).toBeVisible();

    await gotoReady(page, '/coupons');
    await capture(page, testInfo, '16-coupons');

    expectNoConsoleErrors(errors);

    const admin = await newWatchedPage(browser, testInfo);
    try {
      await login(admin.page, accounts.admin);
      await gotoReady(admin.page, `/admin/bookings/${bookingId}`);
      await capture(admin.page, testInfo, '48-admin-booking-detail');
      expectNoConsoleErrors(admin.errors);
    } finally {
      await admin.context.close();
    }
  } finally {
    await context.close();
  }
});

test('좌석 구역 탭', async ({ browser }, testInfo) => {
  const { page, errors, context } = await newWatchedPage(browser, testInfo);
  try {
    await login(page, accounts.user);
    const availableSeats = await openSeats(page);
    await availableSeats.first().click();

    const tabs = page.getByRole('tablist', { name: '좌석 구역' });
    const firstTab = tabs.getByRole('tab', { name: '1층 A구역' });
    const secondTab = tabs.getByRole('tab', { name: '1층 B구역' });
    await firstTab.focus();
    await firstTab.press('ArrowRight');
    await expect(secondTab).toBeFocused();
    await expect(secondTab).toHaveAttribute('aria-selected', 'true');
    const panels = page.getByRole('tabpanel');
    await expect(panels).toHaveCount(1);
    const panel = page.getByRole('tabpanel', { name: '1층 B구역' });
    await page.keyboard.press('Tab');
    await expect(
      panel.getByRole('button', { name: /^1층 B구역 1열 1번,/ }),
    ).toBeFocused();

    const viewport = panel.locator('[data-seat-viewport]');
    const rowNumber = viewport.getByText('1열', { exact: true });
    if (testInfo.project.use.isMobile) {
      await expect(panel.getByText('좌우로 밀어 보세요.')).toBeVisible();
      await expect(viewport).toHaveAttribute('data-more-seats', 'true');
    }
    await page.keyboard.press('End');
    await expect(
      panel.getByRole('button', { name: /^1층 B구역 1열 10번,/ }),
    ).toBeFocused();
    await expect(viewport).toHaveAttribute('data-more-seats', 'false');
    const viewportBox = await viewport.boundingBox();
    const rowBox = await rowNumber.boundingBox();
    if (!viewportBox || !rowBox) throw new Error('행 번호를 측정할 수 없어요.');
    expect(rowBox.x - viewportBox.x).toBeGreaterThanOrEqual(0);
    expect(rowBox.x - viewportBox.x).toBeLessThanOrEqual(6);

    await firstTab.click();
    await expect(panels).toHaveCount(1);
    await expect(availableSeats.first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await availableSeats.nth(1).click();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(2);

    // 문서 전체를 캡처할 때 sticky 머리글과 요약 바를 초기 위치에 둔다.
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, testInfo, '12-seats');
    expectNoConsoleErrors(errors);
  } finally {
    await context.close();
  }
});
