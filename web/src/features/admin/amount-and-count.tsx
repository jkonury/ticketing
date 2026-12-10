import { formatCount, formatWon } from '@/lib/money';

/** 금액 아래에 건수를 보조 줄로 붙이는 셀. 건수가 없으면 금액만 보여 준다. */
export function AmountAndCount({
  amount,
  count,
}: {
  amount: number;
  count?: number;
}) {
  return (
    <>
      <div>{formatWon(amount)}</div>
      {count !== undefined && (
        <div className="text-caption font-normal text-fg-muted">
          {formatCount(count)}
        </div>
      )}
    </>
  );
}
