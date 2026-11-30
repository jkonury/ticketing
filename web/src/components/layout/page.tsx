import type { ReactNode, Ref } from 'react';
import { cx } from '@/lib/cx';

export function Page({
  width = 'page',
  narrow = false,
  className,
  children,
  ref,
}: {
  width?: 'page' | 'seats';
  /** 로그인·가입처럼 좁은 폼 화면 */
  narrow?: boolean;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <main
      ref={ref}
      className={cx(
        'mx-auto w-full px-4 py-8 md:px-6 md:py-10',
        narrow && 'auth-layout max-w-110',
        !narrow && (width === 'seats' ? 'max-w-seats' : 'max-w-page'),
        className,
      )}
    >
      {children}
    </main>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'mb-8 flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-line pb-4',
        className,
      )}
    >
      <div className="grid gap-2">
        <h1 className="text-title font-extrabold tracking-tight wrap-anywhere text-fg sm:text-[2.5rem]">
          {title}
        </h1>
        {description ? (
          <p className="text-body text-fg-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex gap-2">{actions}</div> : null}
    </div>
  );
}
