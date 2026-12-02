import { fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  Poster,
  posterHash,
  posterPaletteIndex,
  posterPaletteSize,
} from './poster';

it('같은 공연은 항상 같은 해시와 팔레트를 쓴다', () => {
  expect(posterHash(1, '공연')).toBe(posterHash(1, '공연'));
  expect(posterHash(1, '공연')).not.toBe(posterHash(2, '공연'));
  const index = posterPaletteIndex(7, '제목');
  expect(index).toBe(posterPaletteIndex(7, '제목'));
  expect(index).toBeLessThan(posterPaletteSize);
});

it('이미지가 있으면 img를 쓴다', () => {
  const imageUrl = 'https://example.test/a.png';
  const { getByRole } = render(
    <Poster id={1} title="공연" imageUrl={imageUrl} />,
  );
  expect(getByRole('img', { name: '공연' })).toHaveAttribute('src', imageUrl);
});

it('이미지가 깨지면 생성형 포스터를 유지하고 새 URL은 다시 시도한다', () => {
  const { container, rerender } = render(
    <Poster id={1} title="공연" imageUrl="/missing.png" />,
  );
  const image = container.querySelector('img');
  expect(image).not.toBeNull();
  if (image) fireEvent.error(image);
  expect(container.querySelector('img')).toBeNull();
  expect(container).toHaveTextContent('공');

  const imageUrl = 'https://example.test/replacement.png';
  rerender(<Poster id={1} title="공연" imageUrl={imageUrl} />);
  expect(container.querySelector('img')).toHaveAttribute('src', imageUrl);
});

it('생성형 포스터는 제목 대신 첫 글자와 장르를 표시한다', () => {
  const { container } = render(
    <Poster id={1} title="겨울 음악회" genre="CLASSICAL" />,
  );
  expect(container).toHaveTextContent('겨');
  expect(container).toHaveTextContent('클래식');
  expect(container).not.toHaveTextContent('겨울 음악회');
});
