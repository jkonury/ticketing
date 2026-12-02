import { cx } from '@/lib/cx';
import { genreLabels, type PerformanceGenre } from '@/lib/performance-genre';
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
  /** 생성형 포스터의 무늬와 장르 표시를 정한다. 미분류 공연은 null을 넘긴다. */
  genre?: PerformanceGenre | null;
  eager?: boolean;
  className?: string;
}

/** 이미지가 없을 때의 생성형 포스터는 제목을 쓰지 않는다. 제목은 주변 텍스트가 맡는다. */
export function Poster({
  id,
  title,
  imageUrl,
  genre,
  eager = false,
  className,
}: PosterProps) {
  const hash = posterHash(id, title);
  const pattern = genre
    ? genrePatterns[genre]
    : patterns[(hash >>> 8) % patterns.length];

  return (
    <div
      data-visual-mask
      className={cx(
        'relative isolate aspect-[3/4] w-full overflow-hidden',
        backgrounds[posterPaletteIndex(id, title)],
        className,
      )}
    >
      <div aria-hidden="true" className="absolute inset-0">
        <div className={cx('poster-art absolute inset-0', pattern)} />
        <span className="poster-initial">{Array.from(title.trim())[0]}</span>
        {genre && (
          <span className="absolute top-3 left-3 text-caption font-bold tracking-wide text-white/80">
            {genreLabels[genre]}
          </span>
        )}
      </div>
      {imageUrl && (
        <PosterImage key={imageUrl} url={imageUrl} alt={title} eager={eager} />
      )}
    </div>
  );
}
