import { Page } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <Page className="pt-4 md:pt-6">
      <div role="status" aria-label="불러오는 중">
        <Skeleton className="h-84 w-full rounded-card sm:h-110 lg:h-128" />
        <Skeleton className="mt-section mb-4 h-9 w-28" />
        <Skeleton className="h-44 w-full rounded-card sm:h-78" />
        <Skeleton className="mt-section mb-3 h-9 w-28 md:mt-section-wide" />
        <Skeleton className="mb-4 h-11 w-full" />
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full rounded-card" />
          ))}
        </div>
      </div>
    </Page>
  );
}
