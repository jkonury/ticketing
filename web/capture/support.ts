import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';

export const password = 'demo-password-123';
export const accounts = {
  user: 'demo-user@openseat.local',
  organizer: 'demo-organizer@openseat.local',
  admin: 'demo-admin@openseat.local',
};

const outDir = path.resolve(__dirname, '../../build/ui-capture');

// 알려진 무해 메시지는 여기에 정규식으로 추가한다.
const ignoredConsole: RegExp[] = [];

export type Watched = { page: Page; errors: string[] };

export async function newWatchedPage(
  browser: Browser,
  testInfo: TestInfo,
): Promise<Watched & { context: BrowserContext }> {
  const { baseURL, viewport, isMobile, hasTouch, deviceScaleFactor } =
    testInfo.project.use;
  const context = await browser.newContext({
    baseURL,
    viewport,
    isMobile,
    hasTouch,
    deviceScaleFactor,
    ignoreHTTPSErrors: true,
  });
  await context.addInitScript(() => {
    new PerformanceObserver((list) => {
      const last = list.getEntries().at(-1);
      if (last)
        performance.measure('capture-lcp', { start: 0, end: last.startTime });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const keep = (text: string) => !ignoredConsole.some((r) => r.test(text));
  page.on('pageerror', (e) => {
    if (keep(e.message)) errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && keep(m.text()))
      errors.push(`console: ${m.text()}`);
  });
  return { page, errors, context };
}

export function expectNoConsoleErrors(errors: string[]) {
  expect(errors, '콘솔 오류·pageerror').toEqual([]);
}

export type CaptureOptions = {
  viewportOnly?: boolean;
  // 지정하면 VISUAL=1일 때 기준 이미지와 비교한다. mask는 실행마다 달라지는 영역이다.
  // 목록처럼 길이가 실행마다 달라지는 화면은 fullPage: false(첫 화면만), 배경이 가변인 오버레이는
  // target(요소만)으로 좁혀 비교한다.
  visual?: { mask?: Locator[]; fullPage?: boolean; target?: Locator };
};

export async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
  options: CaptureOptions = {},
) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(outDir, testInfo.project.name, `${name}.png`),
    fullPage: !options.viewportOnly,
    animations: 'disabled',
  });
  const layout = await page.evaluate(() => {
    const root = document.documentElement;
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        getComputedStyle(element).visibility === 'visible'
      );
    };
    const smallText = Array.from(document.querySelectorAll('body *')).filter(
      (element) =>
        visible(element) &&
        element.getAttribute('aria-hidden') !== 'true' &&
        parseFloat(getComputedStyle(element).fontSize) < 14 &&
        Array.from(element.childNodes).some(
          (node) =>
            node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        ),
    );
    const desktop = window.matchMedia('(min-width: 64rem)').matches;
    const smallControls = Array.from(
      document.querySelectorAll(
        'a[href],button,input:not([type="hidden"]),select,textarea',
      ),
    ).filter((element) => {
      const rect = element.getBoundingClientRect();
      const minimum =
        desktop && element.closest('[data-seat-viewport]') ? 24 : 44;
      return (
        visible(element) &&
        !element.matches(':disabled') &&
        (rect.width < minimum - 0.1 || rect.height < minimum - 0.1)
      );
    });
    return {
      width: root.clientWidth,
      scrollWidth: root.scrollWidth,
      // Next.js는 이동한 뒤에도 이전 화면을 DOM에 숨겨 둔다.
      headings: Array.from(document.querySelectorAll('h1')).filter(visible)
        .length,
      brokenImages: Array.from(document.images)
        .filter((img) => img.complete && !img.naturalWidth)
        .map((img) => img.src),
      smallText: smallText.map((element) => element.textContent?.trim()),
      smallControls: smallControls.map(
        (element) =>
          element.getAttribute('aria-label') ??
          (element.textContent?.trim() ||
            element.id ||
            element.outerHTML.slice(0, 80)) +
            ` ${Math.round(element.getBoundingClientRect().width)}x${Math.round(element.getBoundingClientRect().height)}`,
      ),
      lcpMs:
        Math.round(
          performance.getEntriesByName('capture-lcp').at(-1)?.duration ?? 0,
        ) || null,
    };
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const axe = violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target),
  }));
  await writeFile(
    path.join(outDir, testInfo.project.name, `${name}.json`),
    JSON.stringify({ ...layout, axe }, null, 2) + '\n',
  );
  expect.soft(layout.scrollWidth, `${name}: 가로 넘침`).toBe(layout.width);
  expect.soft(layout.headings, `${name}: h1`).toBe(1);
  expect.soft(layout.brokenImages, `${name}: 깨진 포스터`).toEqual([]);
  expect.soft(layout.smallText, `${name}: 14px 미만 글자`).toEqual([]);
  expect
    .soft(layout.smallControls, `${name}: 최소 크기 미만 조작 대상`)
    .toEqual([]);
  expect.soft(axe, `${name}: axe 위반`).toEqual([]);
  // 기준 이미지는 CI(ubuntu)에서만 만든다. 로컬 렌더링은 달라 기본은 비교하지 않는다.
  if (
    options.visual &&
    process.env.VISUAL === '1' &&
    testInfo.project.name !== 'compact'
  ) {
    const { mask, fullPage = true, target } = options.visual;
    const common = {
      animations: 'disabled' as const,
      mask,
      maxDiffPixelRatio: 0.01,
    };
    if (target)
      await expect.soft(target).toHaveScreenshot(`${name}.png`, common);
    else
      await expect.soft(page).toHaveScreenshot(`${name}.png`, {
        ...common,
        fullPage,
      });
  }
}

export async function gotoPerformance(
  page: Page,
  title: string,
  genre: string,
) {
  await gotoReady(page, `/?genre=${genre}`);
  const href = await page
    .locator('a[href^="/performances/"]')
    .filter({
      has: page.getByRole('heading', { name: title, exact: true }),
    })
    .getAttribute('href');
  if (!href) throw new Error(`시연 공연 링크를 찾을 수 없어요: ${title}`);
  await gotoReady(page, href);
  await expect(
    page.getByRole('heading', { name: title, level: 1 }),
  ).toBeVisible();
}

export async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(password);
  await page.getByRole('button', { name: '로그인' }).click();
  // 로그인하면 현재 페이지에서 이동한다.
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), {
    timeout: 30_000,
  });
}

export async function gotoReady(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => undefined);
}
