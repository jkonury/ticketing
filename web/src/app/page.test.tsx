import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getPerformances } from '@/server/api/catalog';
import Home from './page';

vi.mock('@/server/api/catalog', () => ({ getPerformances: vi.fn() }));

afterEach(cleanup);

const featured = {
  id: 1,
  title: '한여름 밤의 음악회',
  venueName: '오픈석 공연장',
  firstStartsAt: '2026-12-01T10:00:00Z',
};

it('추천 공연을 첫 페이지의 추천 영역에 한 번만 표시한다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({
    items: [
      featured,
      { id: 2, title: '겨울 음악회', venueName: '오픈석 공연장' },
    ],
  });

  render(await Home({ searchParams: Promise.resolve({}) }));

  expect(
    screen.getByRole('heading', { name: '공연을 만나는 자리', level: 1 }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: '공연 둘러보기' })).toHaveAttribute(
    'href',
    '#performances',
  );
  const featuredRegion = screen.getByRole('region', { name: '추천 공연' });
  const catalog = screen.getByRole('region', { name: '공연 목록' });
  expect(
    within(featuredRegion).getByRole('heading', { name: featured.title }),
  ).toBeVisible();
  expect(
    within(catalog).queryByRole('heading', { name: featured.title }),
  ).not.toBeInTheDocument();
  expect(
    within(catalog).getByRole('heading', { name: '겨울 음악회' }),
  ).toBeVisible();
});

it('장르를 선택하면 해당 공연을 목록에 표시하고 추천 영역을 숨긴다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({ items: [featured] });

  render(await Home({ searchParams: Promise.resolve({ genre: 'CLASSICAL' }) }));

  expect(getPerformances).toHaveBeenCalledWith(
    undefined,
    undefined,
    'CLASSICAL',
  );
  expect(
    within(screen.getByRole('navigation', { name: '공연 장르' })).getByRole(
      'link',
      { name: '클래식' },
    ),
  ).toHaveAttribute('aria-current', 'page');
  expect(
    screen.queryByRole('region', { name: '추천 공연' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: '공연 둘러보기' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: '공연 목록', level: 1 }),
  ).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: '공연 목록' })).getByRole(
      'heading',
      { name: featured.title },
    ),
  ).toBeVisible();
});

it('다음 목록은 장르와 커서를 유지하고 긴 공연명도 전체를 읽을 수 있다', async () => {
  const title = '도시의밤을채우는음악과춤의이야기'.repeat(4);
  vi.mocked(getPerformances).mockResolvedValue({
    items: [{ ...featured, title, genre: 'CLASSICAL' }],
    nextCursor: 12,
  });

  render(
    await Home({
      searchParams: Promise.resolve({ genre: 'CLASSICAL', cursor: '42' }),
    }),
  );

  expect(getPerformances).toHaveBeenCalledWith(42, undefined, 'CLASSICAL');
  expect(screen.getByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByRole('link', { name: '다음 공연 목록' })).toHaveAttribute(
    'href',
    '/?genre=CLASSICAL&cursor=12#performances',
  );
});

it.each([null, '/missing.png'])(
  '포스터가 없거나 로드에 실패하면 전체 제목을 대체 그래픽에 표시한다 (%s)',
  async (posterUrl) => {
    vi.mocked(getPerformances).mockResolvedValue({
      items: [{ ...featured, genre: 'CLASSICAL', posterUrl }],
    });

    render(
      await Home({ searchParams: Promise.resolve({ genre: 'CLASSICAL' }) }),
    );

    const card = within(
      screen.getByRole('region', { name: '공연 목록' }),
    ).getByRole('link', { name: new RegExp(featured.title) });
    if (posterUrl) fireEvent.error(within(card).getByRole('img'));
    expect(within(card).queryByRole('img')).not.toBeInTheDocument();
    expect(
      within(card).getByText(featured.title, { selector: 'p' }),
    ).toBeVisible();
  },
);
