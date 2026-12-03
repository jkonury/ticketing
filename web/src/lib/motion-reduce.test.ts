import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const transition = /(?<![\w:-])transition(?:-[\w[\]-]+)?(?![\w-])/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

describe('감소된 모션 (ADR 0063 결정 5)', () => {
  it('transition 클래스는 같은 줄에 motion-reduce:transition-none을 함께 둔다', () => {
    const missing = sources(root).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          transition.test(line) &&
          !line.includes('motion-reduce:transition-none')
            ? [`${file.slice(root.length + 1)}:${index + 1}`]
            : [],
        ),
    );
    expect(missing).toEqual([]);
  });
});
