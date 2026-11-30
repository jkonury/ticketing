import { Page } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <Page className="pt-3 md:pt-5">
      <div role="status" aria-label="불러오는 중">
        <Skeleton className="mb-4 h-11 w-24 rounded-control md:mb-6" />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-x-8">
          <div className="grid grid-cols-[clamp(5rem,24vw,8rem)_minmax(0,1fr)] items-center gap-4 rounded-card border border-line p-4 sm:grid-cols-[minmax(8rem,2fr)_minmax(0,3fr)] sm:gap-6 sm:p-6">
            <Skeleton className="aspect-[3/4] w-full rounded-control" />
            <div className="grid gap-3">
              <Skeleton className="h-9 w-5/6" />
              <Skeleton className="h-5 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-48 w-full rounded-card" />
          <Skeleton className="h-12 w-full max-w-prose" />
        </div>
      </div>
    </Page>
  );
}
