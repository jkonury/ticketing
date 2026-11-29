import type { Key, ReactNode } from 'react';
import { EmptyState } from './feedback';

interface RecordColumn<T> {
  label: string;
  cell: (item: T) => ReactNode;
}

export function RecordTable<T>({
  label,
  items,
  getKey,
  rowHeading,
  columns,
}: {
  label: string;
  items: readonly T[];
  getKey: (item: T) => Key;
  rowHeading: RecordColumn<T>;
  columns: readonly RecordColumn<T>[];
}) {
  if (items.length === 0) {
    return <EmptyState title="조회 결과가 없어요" className="my-5" />;
  }

  return (
    <table
      aria-label={label}
      role="table"
      className="my-5 block w-full border-collapse text-body lg:table lg:bg-surface"
    >
      <thead
        role="rowgroup"
        className="sr-only lg:not-sr-only lg:table-header-group"
      >
        <tr role="row">
          {[rowHeading, ...columns].map((column) => (
            <th
              key={column.label}
              role="columnheader"
              scope="col"
              className="border-b border-line px-3 py-3 text-left text-caption font-semibold text-fg-muted"
            >
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="grid gap-3 lg:table-row-group">
        {items.map((item) => (
          <tr
            key={getKey(item)}
            role="row"
            className="grid gap-x-4 rounded-card border border-line bg-surface px-4 py-1 sm:grid-cols-2 lg:table-row lg:rounded-none lg:border-0 lg:p-0"
          >
            <th
              role="rowheader"
              scope="row"
              className="col-span-full min-w-0 py-3 text-left font-bold wrap-anywhere lg:border-b lg:border-line lg:px-3"
            >
              {rowHeading.cell(item)}
            </th>
            {columns.map((column) => (
              <td
                key={column.label}
                role="cell"
                className="grid min-w-0 grid-cols-[minmax(4rem,1fr)_minmax(0,2fr)] items-start gap-2 border-t border-line py-2 wrap-anywhere lg:table-cell lg:border-t-0 lg:border-b lg:px-3 lg:py-3"
              >
                <span
                  aria-hidden="true"
                  className="text-caption break-keep text-fg-muted lg:hidden"
                >
                  {column.label}
                </span>
                <div>{column.cell(item)}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
