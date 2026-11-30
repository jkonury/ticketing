import { Page } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <Page className="pt-4 md:pt-6">
      <div role="status" aria-label="불러오는 중">
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <Skeleton className="h-52 w-full rounded-card sm:h-68 lg:h-84" />
          <Skeleton className="h-44 w-full rounded-card sm:h-56 lg:h-full" />
        </div>
        <Skeleton className="mt-section mb-3 h-9 w-28 md:mt-section-wide" />
        <Skeleton className="mb-4 h-11 w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full rounded-card" />
          ))}
        </div>
      </div>
    </Page>
  );
}
