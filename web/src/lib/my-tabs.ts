export const myTabs = [
  { id: 'upcoming', label: '예정', view: 'UPCOMING' },
  { id: 'past', label: '지난 공연', view: 'PAST' },
  { id: 'cancelled', label: '취소', view: 'CANCELLED' },
] as const;

export type MyTab = (typeof myTabs)[number]['id'];

/** 알 수 없는 값은 기본 탭(예정)으로 본다. */
export function parseMyTab(value: string | undefined): MyTab {
  return myTabs.find((tab) => tab.id === value)?.id ?? 'upcoming';
}

export function myTabHref(tab: MyTab, cursor?: number) {
  const query = new URLSearchParams();
  if (tab !== 'upcoming') query.set('tab', tab);
  if (cursor !== undefined) query.set('cursor', String(cursor));
  const text = query.toString();
  return text ? `/my?${text}` : '/my';
}
