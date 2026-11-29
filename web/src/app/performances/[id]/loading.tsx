import { Page } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <Page className="pt-3 md:pt-5">
      <div role="status" aria-label="불러오는 중">
        <Skeleton className="mb-4 h-11 w-24 rounded-control md:mb-6" />
        <div className="grid grid-cols-[clamp(5rem,24vw,8rem)_minmax(0,1fr)] items-center gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-x-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-12">
          <Skeleton className="aspect-[3/4] w-full rounded-card sm:row-span-2" />
          <div className="grid gap-3 sm:self-end">
            <Skeleton className="h-9 w-5/6 max-w-100" />
            <Skeleton className="h-5 w-1/2 max-w-48" />
          </div>
          <Skeleton className="col-span-2 h-12 w-full max-w-prose sm:col-span-1 sm:self-start" />
        </div>
        <div className="mt-8 grid gap-8 border-t border-line pt-6 md:mt-12 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:pt-8 lg:gap-12">
          <Skeleton className="h-48 w-full rounded-card" />
          <Skeleton className="h-48 w-full rounded-card" />
        </div>
      </div>
    </Page>
  );
}
