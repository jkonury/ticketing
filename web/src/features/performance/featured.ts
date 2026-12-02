import { dDayLabel } from '@/lib/datetime';
import type { CatalogItem } from './performance-card';

export const featuredLimit = 4;

/** 포스터와 회차가 있는 공연을 먼저, 이어서 회차가 있는 공연, 나머지 순으로 최대 4건. 2건 미만이면 고르지 않는다. */
export function pickFeatured(items: CatalogItem[]) {
  if (items.length < 2) return [];
  const rank = (item: CatalogItem) =>
    item.posterUrl && item.firstStartsAt ? 0 : item.firstStartsAt ? 1 : 2;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .slice(0, featuredLimit)
    .map(({ item }) => item);
}

/** Hero(클라이언트)에 넘기는 직렬화 가능한 값. */
export function toFeaturedSlide(item: CatalogItem, now: Date) {
  return {
    id: item.id,
    title: item.title,
    genre: item.genre ?? null,
    venueName: item.venueName,
    firstStartsAt: item.firstStartsAt ?? null,
    minimumPrice: item.minimumPrice ?? null,
    posterUrl: item.posterUrl ?? null,
    dDay: item.firstStartsAt ? dDayLabel(item.firstStartsAt, now) : null,
  };
}

export type FeaturedSlide = ReturnType<typeof toFeaturedSlide>;
