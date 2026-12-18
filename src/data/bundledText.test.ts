import verseCounts from './verse-counts.json';
import { KRV_BOOKS } from './bible/krv/index';
import { WEB_BOOKS } from './bible/web/index';
import {
  BUNDLED_TRANSLATIONS,
  bundledVerseCount,
  getBundledChapter,
  isBundledTranslation,
  type BundledTranslation,
} from './bundledText';

const VERSIONS: BundledTranslation[] = ['KRV', 'WEB'];
const BOOKS = verseCounts.books;

/** 역본별 전수 순회 — 번들 무결성 검사에 쓴다 */
function walk(version: BundledTranslation): {
  chapters: number;
  verses: number;
  problems: string[];
} {
  let chapters = 0;
  let verses = 0;
  const problems: string[] = [];
  for (const book of BOOKS) {
    for (let ch = 1; ch <= book.chapterCount; ch += 1) {
      const lines = getBundledChapter(version, book.order, ch);
      chapters += 1;
      verses += lines.length;
      if (lines.length === 0) problems.push(`${book.name_ko} ${ch}장 비어 있음`);
      let prev = 0;
      for (const line of lines) {
        if (line.verse <= prev)
          problems.push(`${book.name_ko} ${ch}:${line.verse} 절 번호 역행·중복`);
        prev = line.verse;
        if (line.text.trim().length === 0)
          problems.push(`${book.name_ko} ${ch}:${line.verse} 본문 비어 있음`);
        if (/<[^>]+>/.test(line.text))
          problems.push(`${book.name_ko} ${ch}:${line.verse} 마크업 잔존`);
      }
    }
  }
  return { chapters, verses, problems };
}

const walked = new Map(VERSIONS.map((v) => [v, walk(v)]));

describe('번들 본문 무결성', () => {
  it.each(VERSIONS)('%s: 66권 1189장이 모두 들어 있다', (version) => {
    expect(walked.get(version)?.chapters).toBe(1189);
    expect(BOOKS).toHaveLength(66);
  });

  it.each(VERSIONS)('%s: 빈 절·마크업 잔존·절 번호 이상이 없다', (version) => {
    expect(walked.get(version)?.problems).toEqual([]);
  });

  it('색인이 가리키는 파일의 역본·권 번호가 색인 위치와 맞는다', () => {
    const wrong: string[] = [];
    for (const [version, loaders] of [
      ['KRV', KRV_BOOKS],
      ['WEB', WEB_BOOKS],
    ] as const) {
      for (const book of BOOKS) {
        const data = loaders[book.order]?.();
        if (data?.version !== version || data?.order !== book.order) {
          wrong.push(`${version} ${book.order}권 → ${data?.version} ${data?.order}권`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('역본별 절 수가 생성 당시와 같다', () => {
    expect(walked.get('KRV')?.verses).toBe(31103);
    expect(walked.get('WEB')?.verses).toBe(31098);
  });

  it('장 완독 기준은 번들 역본 중 최소 절 수다', () => {
    const wrong: string[] = [];
    for (const book of BOOKS) {
      for (let ch = 1; ch <= book.chapterCount; ch += 1) {
        const expected = Math.min(
          bundledVerseCount('KRV', book.order, ch),
          bundledVerseCount('WEB', book.order, ch),
        );
        if (book.verses[ch - 1] !== expected) {
          wrong.push(`${book.name_ko} ${ch}장: 기준 ${book.verses[ch - 1]} / 최소 ${expected}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('getBundledChapter', () => {
  it('개역한글 창세기 1장 1절을 그대로 돌려준다', () => {
    const lines = getBundledChapter('KRV', 1, 1);
    expect(lines[0]).toEqual({ verse: 1, text: '태초에 하나님이 천지를 창조하시니라' });
    expect(lines).toHaveLength(31);
  });

  it('WEB 요한복음 1장 1절을 돌려준다', () => {
    expect(getBundledChapter('WEB', 43, 1)[0]?.text).toContain('In the beginning was the Word');
  });

  it('반환값을 바꿔도 다음 호출에 영향이 없다', () => {
    const first = getBundledChapter('KRV', 1, 1);
    first.splice(0, first.length);
    first.push({ verse: 99, text: '오염' });
    expect(getBundledChapter('KRV', 1, 1)[0]?.text).toBe('태초에 하나님이 천지를 창조하시니라');
  });

  it.each([
    [0, 1],
    [67, 1],
    [1, 0],
    [1, 51],
  ])('범위를 벗어난 %i권 %i장은 예외다', (order, chapter) => {
    expect(() => getBundledChapter('KRV', order, chapter)).toThrow();
  });
});

describe('번들 역본 메타', () => {
  it('두 역본 모두 출처 표기를 들고 있다', () => {
    expect(BUNDLED_TRANSLATIONS.map((t) => t.id)).toEqual(['KRV', 'WEB']);
    for (const t of BUNDLED_TRANSLATIONS) {
      expect(t.attribution.length).toBeGreaterThan(0);
      expect(t.label.length).toBeGreaterThan(0);
    }
  });

  it('개역한글 출처는 대한성서공회를 밝힌다', () => {
    expect(BUNDLED_TRANSLATIONS.find((t) => t.id === 'KRV')?.attribution).toContain('대한성서공회');
  });

  it('isBundledTranslation은 아는 역본만 받아들인다', () => {
    expect(isBundledTranslation('KRV')).toBe(true);
    expect(isBundledTranslation('WEB')).toBe(true);
    expect(isBundledTranslation('KJV')).toBe(false);
    expect(isBundledTranslation('')).toBe(false);
  });
});

describe('bundledVerseCount', () => {
  it('장의 절 수를 센다', () => {
    expect(bundledVerseCount('KRV', 1, 1)).toBe(31);
    expect(bundledVerseCount('KRV', 19, 117)).toBe(2);
  });

  it('범위를 벗어나면 예외다', () => {
    expect(() => bundledVerseCount('WEB', 1, 51)).toThrow();
  });
});
