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
  await expect(
    page.getByRole('heading', { name: '라스트 발레 나이트', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('새봄 콘서트홀', { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: '예매 진행 단계' })
      .locator('[aria-current="step"]'),
  ).toHaveText('좌석 선택');
  return availableSeats;
}

test('관람객 화면과 예매 흐름', async ({ browser }, testInfo) => {
  const { page, errors, context } = await newWatchedPage(browser, testInfo);
  try {
    await login(page, accounts.user);
    await gotoReady(page, '/');
    await capture(page, testInfo, '10-home-loggedin');

    const header = page.getByRole('navigation', { name: '주 메뉴' });
    await expect(header.getByRole('link', { name: '공연 목록' })).toBeVisible();
    await expect(header.getByRole('link', { name: '내 예매' })).toBeVisible();
    const account = header.getByRole('button', { name: '계정 메뉴' });
    await account.click();
    const accountSheet = page.getByRole('dialog', { name: '계정 메뉴' });
    await expect(
      accountSheet.getByRole('link', { name: '쿠폰' }),
    ).toBeVisible();
    await expect(
      accountSheet.getByRole('button', { name: '로그아웃' }),
    ).toBeVisible();
    await capture(page, testInfo, '11-header-menu', {
      visual: testInfo.project.use.isMobile
        ? { target: accountSheet }
        : undefined,
    });
    await page.keyboard.press('Escape');
    await expect(account).toBeFocused();

    const availableSeats = await openSeats(page);
    await availableSeats.first().click();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
    await availableSeats.first().click();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(2);

    await page.getByRole('button', { name: '2석 예매하기' }).click();
    await expect(
      page.getByRole('heading', { name: '결제', exact: true }),
    ).toBeVisible();
    const currentStep = page
      .getByRole('list', { name: '예매 진행 단계' })
      .locator('[aria-current="step"]');
    await expect(currentStep).toHaveText('결제');
    // 쿠폰 패널은 마운트 후 목록을 불러오고, 불러오기 전에도 "없습니다"를 보여 준다.
    // 시드 관람객은 미사용 쿠폰이 있으므로 선택 상자가 뜰 때까지 기다린다.
    await expect(
      page.getByRole('radiogroup', { name: '쿠폰 선택' }),
    ).toBeVisible();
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
    // 취소한 예매는 취소 탭에 나타난다.
    await page
      .getByRole('navigation', { name: '예매 구분' })
      .getByRole('link', { name: '취소' })
      .click();
    await expect(page).toHaveURL(/tab=cancelled/);
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: '라스트 발레 나이트' })
        .first()
        .getByText('취소', { exact: true }),
    ).toBeVisible();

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
    const firstTab = tabs.getByRole('tab', { name: /^1층 A구역 선택 가능/ });
    const secondTab = tabs.getByRole('tab', { name: /^1층 B구역 선택 가능/ });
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
    const rowNumber = viewport.getByText('1열', { exact: true }).first();
    const firstSeat = panel.getByRole('button', {
      name: /^1층 B구역 1열 1번,/,
    });
    const secondSeat = panel.getByRole('button', {
      name: /^1층 B구역 1열 2번,/,
    });
    const firstBox = await firstSeat.boundingBox();
    const secondBox = await secondSeat.boundingBox();
    if (!firstBox || !secondBox)
      throw new Error('좌석 크기를 측정할 수 없어요.');
    const seatSize = testInfo.project.use.isMobile ? 44 : 28;
    expect(firstBox.width).toBe(seatSize);
    expect(firstBox.height).toBe(seatSize);
    expect(secondBox.x - firstBox.x - firstBox.width).toBe(4);
    if (testInfo.project.use.isMobile) {
      await expect(panel.getByText('좌우로 밀어 보세요.')).toBeVisible();
      await expect(viewport).toHaveAttribute('data-more-seats', 'true');
    } else {
      expect(
        await viewport.evaluate(
          (element) => element.scrollWidth - element.clientWidth,
        ),
      ).toBe(0);
    }
    await page.keyboard.press('End');
    await expect(
      panel.getByRole('button', { name: /^1층 B구역 1열 10번,/ }),
    ).toBeFocused();
    await expect(viewport).toHaveAttribute('data-more-seats', 'false');
    const viewportBox = await viewport.boundingBox();
    const rowBox = await rowNumber.boundingBox();
    if (!viewportBox || !rowBox) throw new Error('행 번호를 측정할 수 없어요.');
    // 데스크톱은 격자를 가운데 정렬하므로, 스크롤 중 행 번호 고정은 모바일에서만 확인한다.
    if (testInfo.project.use.isMobile) {
      expect(rowBox.x - viewportBox.x).toBeGreaterThanOrEqual(0);
      expect(rowBox.x - viewportBox.x).toBeLessThanOrEqual(6);
    }

    await firstTab.click();
    await expect(panels).toHaveCount(1);
    await expect(
      panels.getByRole('button', { name: /내 선택$/, pressed: true }),
    ).toBeVisible();
    await availableSeats.first().click();
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(2);

    // 문서 전체를 캡처할 때 sticky 머리글과 요약 바를 초기 위치에 둔다.
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, testInfo, '12-seats');
    const summary = page.getByRole('complementary', { name: '예매 요약' });
    if (testInfo.project.use.isMobile) {
      const lastSeat = panels.locator('[data-seat-viewport] button').last();
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      await panels.locator('[data-seat-viewport]').evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
      });
      const seatBox = await lastSeat.boundingBox();
      const summaryBox = await summary.boundingBox();
      if (!seatBox || !summaryBox)
        throw new Error('좌석과 요약 바 위치를 측정할 수 없어요.');
      expect(seatBox.y).toBeGreaterThan(65);
      expect(seatBox.y + seatBox.height).toBeLessThan(summaryBox.y);
      await capture(page, testInfo, '12-seats-bottom', { viewportOnly: true });

      await summary
        .getByRole('button', { name: '선택한 좌석 보기 2 / 4석' })
        .click();
      const sheet = page.getByRole('dialog', { name: '선택한 좌석' });
      const releaseButtons = sheet.getByRole('button', { name: /해제$/ });
      await expect(releaseButtons).toHaveCount(2);
      await capture(page, testInfo, '12-seats-sheet', { viewportOnly: true });
      await releaseButtons.first().click();
      await expect(releaseButtons).toHaveCount(1);
      await sheet.getByRole('button', { name: '닫기' }).click();
      await expect(
        summary.getByRole('button', { name: '1석 예매하기' }),
      ).toBeEnabled();
    } else {
      // 1440px 폭을 유지하면서 패널이 상단에 붙을 만큼 세로 스크롤 공간을 확보한다.
      await page.setViewportSize({ width: 1440, height: 700 });
      const stickyTop = await summary.evaluate((element) => {
        const top = Number.parseFloat(getComputedStyle(element).top);
        window.scrollBy(0, element.getBoundingClientRect().top - top + 24);
        return top;
      });
      await expect
        .poll(() =>
          summary.evaluate((element) => element.getBoundingClientRect().top),
        )
        .toBeCloseTo(stickyTop, 0);
      await capture(page, testInfo, '12-seats-sticky', { viewportOnly: true });
    }
    expectNoConsoleErrors(errors);
  } finally {
    await context.close();
  }
});
