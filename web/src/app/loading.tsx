import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <main>
      <div role="status" aria-label="불러오는 중">
        <Skeleton className="h-56 w-full rounded-none sm:h-72 lg:h-80" />
        <div className="mx-auto max-w-page px-4 pt-4 pb-8 md:px-6 md:pt-6 md:pb-10">
          <Skeleton className="mb-3 h-7 w-28 md:h-9" />
          <Skeleton className="mb-section h-44 w-full rounded-card md:mb-section-wide md:h-52" />
          <Skeleton className="mb-3 h-9 w-28" />
          <Skeleton className="mb-5 h-11 w-full md:mb-6" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4] w-full rounded-card" />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
