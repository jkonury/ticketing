import Link from 'next/link';
import { buttonClassName } from '@/components/ui/button';
import { nextPageHref } from './admin-filters';

/** 목록 아래의 "다음 페이지" 링크. 다음 커서가 없으면 그리지 않는다. */
export function NextPageLink({
  path,
  filters,
  cursor,
}: {
  path: string;
  filters: Parameters<typeof nextPageHref>[1];
  cursor: string | number | null | undefined;
}) {
  if (cursor === null || cursor === undefined || cursor === '') return null;
  return (
    <Link
      href={nextPageHref(path, filters, cursor)}
      className={buttonClassName({ variant: 'secondary' })}
    >
      다음 페이지
    </Link>
  );
}
