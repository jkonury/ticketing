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
// 요청 밖에서 렌더하므로 요청 시점 표시만 대신한다.
vi.mock('next/server', () => ({ connection: async () => {} }));

afterEach(cleanup);

const featured = {
  id: 1,
  title: '한여름 밤의 음악회',
  venueName: '오픈석 공연장',
  firstStartsAt: '2026-12-01T10:00:00Z',
};

const venue = '오픈석 공연장';
const shows = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    title: `공연 ${i + 1}`,
    venueName: venue,
    firstStartsAt: '2026-12-24T10:00:00Z',
    posterUrl: `/p${i + 1}.png`,
  }));

it('추천 공연을 Hero와 썸네일 레일에 표시하고 목록에서는 뺀다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({ items: shows(6) });

  render(await Home({ searchParams: Promise.resolve({}) }));

  expect(
    screen.getByRole('heading', { name: '공연을 만나는 자리', level: 1 }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: '공연 둘러보기' })).toHaveAttribute(
    'href',
    '#performances',
  );
  const hero = screen.getByRole('region', { name: '추천 공연' });
  const catalog = screen.getByRole('region', { name: '공연 목록' });
  expect(
    within(hero).getByRole('heading', { name: '공연 1', level: 2 }),
  ).toBeVisible();
  expect(within(hero).getAllByRole('button', { name: /보기$/ })).toHaveLength(
    4,
  );
  expect(
    within(hero).getByRole('link', { name: '공연 1 공연 상세 보기' }),
  ).toHaveAttribute('href', '/performances/1');
  for (const title of ['공연 1', '공연 4'])
    expect(
      within(catalog).queryByRole('heading', { name: title }),
    ).not.toBeInTheDocument();
  expect(
    within(catalog).getByRole('heading', { name: '공연 5' }),
  ).toBeVisible();
  expect(
    within(catalog).getByRole('heading', { name: '공연 6' }),
  ).toBeVisible();
});

it('썸네일을 누르면 해당 공연이 Hero에 나온다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({ items: shows(3) });
  render(await Home({ searchParams: Promise.resolve({}) }));
  const hero = screen.getByRole('region', { name: '추천 공연' });

  fireEvent.click(within(hero).getByRole('button', { name: '공연 3 보기' }));

  expect(
    within(hero).getByRole('heading', { name: '공연 3', level: 2 }),
  ).toBeVisible();
  expect(
    within(hero).getByRole('button', { name: '공연 3 보기' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

it('포스터와 회차가 있는 공연을 먼저 추천한다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({
    items: [
      { id: 1, title: '회차 없음', venueName: venue },
      {
        id: 2,
        title: '포스터 없음',
        venueName: venue,
        firstStartsAt: '2026-12-24T10:00:00Z',
      },
      {
        id: 3,
        title: '포스터 있음',
        venueName: venue,
        firstStartsAt: '2026-12-24T10:00:00Z',
        posterUrl: '/a.png',
      },
    ],
  });
  render(await Home({ searchParams: Promise.resolve({}) }));
  const hero = screen.getByRole('region', { name: '추천 공연' });
  expect(within(hero).getByRole('heading', { level: 2 })).toHaveTextContent(
    '포스터 있음',
  );
});

it.each([0, 1])('공연이 %i건이면 추천 레일을 숨긴다', async (count) => {
  vi.mocked(getPerformances).mockResolvedValue({ items: shows(count) });

  render(await Home({ searchParams: Promise.resolve({}) }));

  expect(
    screen.queryByRole('region', { name: '추천 공연' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: '공연을 만나는 자리', level: 1 }),
  ).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: '공연 목록' })).queryAllByRole(
      'heading',
      { level: 3 },
    ),
  ).toHaveLength(count);
});

it('2건이면 둘 다 추천하고 목록에는 남기지 않는다', async () => {
  vi.mocked(getPerformances).mockResolvedValue({ items: shows(2) });
  render(await Home({ searchParams: Promise.resolve({}) }));
  expect(
    within(screen.getByRole('region', { name: '추천 공연' })).getAllByRole(
      'button',
      { name: /보기$/ },
    ),
  ).toHaveLength(2);
  expect(
    within(screen.getByRole('region', { name: '공연 목록' })).queryAllByRole(
      'heading',
      { level: 3 },
    ),
  ).toHaveLength(0);
});

it('카드에는 첫 회차 일시와 D-day를 표시한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T03:00:00Z'));
  try {
    vi.mocked(getPerformances).mockResolvedValue({
      items: [{ ...featured, firstStartsAt: '2026-12-04T10:00:00Z' }],
    });
    render(await Home({ searchParams: Promise.resolve({}) }));
    const card = within(screen.getByRole('region', { name: '공연 목록' }));
    expect(card.getByText('D-2')).toBeVisible();
    expect(card.getByText('2026. 12. 4.', { exact: false })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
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
  '포스터가 없거나 로드에 실패하면 대체 그래픽을 쓰고 제목은 한 번만 표시한다 (%s)',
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
    expect(within(card).getAllByText(featured.title)).toHaveLength(1);
  },
);
