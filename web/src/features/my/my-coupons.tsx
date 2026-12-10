import type { MyPageView } from '@/server/aggregate/my-page';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState, InlineError } from '@/components/ui/feedback';
import { formatSeoul } from '@/lib/datetime';
import { formatWon } from '@/lib/money';

const statusLabels: Record<string, string> = {
  ISSUED: '사용 가능',
  RESERVED: '예매에 적용 중',
  USED: '사용 완료',
  REVOKED: '회수됨',
  EXPIRED: '기간 만료',
};
export function discountText(definition: {
  discountType: 'FIXED' | 'RATE';
  discountValue: number;
}) {
  return definition.discountType === 'RATE'
    ? `${definition.discountValue}% 할인`
    : `${formatWon(definition.discountValue)} 할인`;
}
export function MyCoupons({ view }: { view: MyPageView }) {
  return (
    <section
      aria-labelledby="my-coupons-title"
      className="grid content-start gap-3"
    >
      <h2 id="my-coupons-title" className="text-heading font-bold text-fg">
        내 쿠폰
      </h2>
      {view.couponsStatus === 'unavailable' ? (
        <InlineError>쿠폰을 불러오지 못했어요</InlineError>
      ) : view.coupons.length === 0 ? (
        <EmptyState title="보유한 쿠폰이 없어요." />
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {view.coupons.map((coupon) => (
            <li key={coupon.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-line bg-brand-soft/40">
                <div className="grid min-w-0 gap-1">
                  <strong className="break-words text-body text-fg">
                    {coupon.definition.name}
                  </strong>
                  <span className="text-heading font-bold text-brand-strong">
                    {discountText(coupon.definition)}
                  </span>
                  <span className="text-caption text-fg-muted">
                    {formatSeoul(coupon.definition.validUntil)}까지
                  </span>
                </div>
                <Badge
                  tone={coupon.status === 'ISSUED' ? 'success' : 'neutral'}
                >
                  {statusLabels[coupon.status] ?? coupon.status}
                </Badge>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
