'use client';

import type { SelectHTMLAttributes } from 'react';
import { Select } from '@/components/ui/input';

/** 값을 바꾸면 바로 폼을 제출한다. JavaScript가 없으면 폼의 제출 버튼을 쓴다. */
export function AutoSubmitSelect(
  props: SelectHTMLAttributes<HTMLSelectElement>,
) {
  return (
    <Select
      {...props}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    />
  );
}
