import { cx } from '@/lib/cx';
import type { PerformanceGenre } from '@/lib/performance-genre';
import { PosterImage } from './poster-image';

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
  'poster-art-strata',
] as const;

const genrePatterns: Record<PerformanceGenre, string> = {
  CONCERT: 'poster-art-beams',
  MUSICAL: 'poster-art-arches',
  PLAY: 'poster-art-curtain',
  CLASSICAL: 'poster-art-orbit',
  SPORTS: 'poster-art-strata',
  EXHIBITION: 'poster-art-grid',
};

export interface PosterProps {
  id: number | string;
  title: string;
  /** 포스터 이미지가 로드되면 생성형 위에 표시한다. */
  imageUrl?: string | null;
  /** 주변에 공연명이 있으면 기본 포스터에서 제목을 생략한다. */
  hideFallbackTitle?: boolean;
  /** 제목 전체가 담긴 대체 포스터를 사용한다. 미분류 공연은 null을 넘긴다. */
  typographicGenre?: PerformanceGenre | null;
  eager?: boolean;
  className?: string;
}

export function Poster({
  id,
  title,
  imageUrl,
  hideFallbackTitle = false,
  typographicGenre,
  eager = false,
  className,
}: PosterProps) {
  const hash = posterHash(id, title);
  const typographic = typographicGenre !== undefined;
  const pattern = typographicGenre
    ? genrePatterns[typographicGenre]
    : patterns[(hash >>> 8) % patterns.length];

  return (
    <div
      data-visual-mask
      className={cx(
        'relative isolate w-full overflow-hidden',
        backgrounds[posterPaletteIndex(id, title)],
        typographic ? 'poster-type grid' : 'aspect-[3/4]',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={
          typographic ? 'relative grid content-end' : 'absolute inset-0'
        }
      >
        <div className={cx('poster-art absolute inset-0', pattern)} />
        {typographic ? (
          <p className="poster-type-title relative font-extrabold break-keep wrap-anywhere text-white">
            {title}
          </p>
        ) : (
          <>
            <span className="poster-initial">
              {Array.from(title.trim())[0]}
            </span>
            {!hideFallbackTitle && (
              <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-fg/85 to-transparent px-3 pt-8 pb-3">
                <p className="text-body font-extrabold break-keep wrap-anywhere text-white">
                  {title}
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {imageUrl && (
        <PosterImage key={imageUrl} url={imageUrl} alt={title} eager={eager} />
      )}
    </div>
  );
}
