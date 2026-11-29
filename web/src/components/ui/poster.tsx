import { cx } from '@/lib/cx';

const backgrounds = [
  'bg-poster-1',
  'bg-poster-2',
  'bg-poster-3',
  'bg-poster-4',
  'bg-poster-5',
  'bg-poster-6',
  'bg-poster-7',
  'bg-poster-8',
] as const;

/** FNV-1a 32비트. 같은 입력은 항상 같은 값을 낸다. */
export function posterHash(id: number | string, title: string): number {
  const input = `${id}:${title}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export const posterPaletteSize = backgrounds.length;

export function posterPaletteIndex(id: number | string, title: string) {
  return posterHash(id, title) % backgrounds.length;
}

const patterns = [
  'poster-art-orbit',
  'poster-art-beams',
  'poster-art-arches',
] as const;

export interface PosterProps {
  id: number | string;
  title: string;
  /** 포스터 이미지가 있으면 생성형 대신 쓴다. */
  imageUrl?: string | null;
  /** 주변에 공연명이 있으면 기본 포스터에서 제목을 생략한다. */
  hideFallbackTitle?: boolean;
  eager?: boolean;
  className?: string;
}

export function Poster({
  id,
  title,
  imageUrl,
  hideFallbackTitle = false,
  eager = false,
  className,
}: PosterProps) {
  const hash = posterHash(id, title);
  return (
    <div
      data-visual-mask
      className={cx(
        'relative isolate aspect-[3/4] w-full overflow-hidden',
        imageUrl ? 'bg-line' : backgrounds[hash % backgrounds.length],
        className,
      )}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- 객체 저장소 공개 주소는 배포 설정으로 정한다.
        <img
          src={imageUrl}
          alt={title}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0">
          <div
            className={cx(
              'poster-art absolute inset-0',
              patterns[(hash >>> 8) % patterns.length],
            )}
          />
          {!hideFallbackTitle && (
            <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-fg/85 to-transparent px-3 pt-8 pb-3">
              <p className="line-clamp-3 text-body font-extrabold break-keep wrap-anywhere text-white">
                {title}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
