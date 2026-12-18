import { chapterRanges, verseRanges } from './dayLog';

// 모형: 1권(창세기류) 3장, 각 장 5절 / 19권(시편류) 2장, 각 장 3절
const LAST_VERSE: Record<string, number> = {
  '1:1': 5,
  '1:2': 5,
  '1:3': 5,
  '19:1': 3,
  '19:2': 3,
};
const lastVerseOf = (bookOrder: number, chapter: number) =>
  LAST_VERSE[`${bookOrder}:${chapter}`] ?? 0;

describe('chapterRanges — 장 단위로 읽은 것을 묶는다', () => {
  it('이어진 장은 한 덩이로 묶는다', () => {
    const ranges = chapterRanges([
      { bookOrder: 19, chapter: 1 },
      { bookOrder: 19, chapter: 2 },
    ]);
    expect(ranges).toEqual([
      { bookOrder: 19, fromChapter: 1, fromVerse: null, toChapter: 2, toVerse: null },
    ]);
  });

  it('떨어진 장은 따로 적는다', () => {
    const ranges = chapterRanges([
      { bookOrder: 1, chapter: 1 },
      { bookOrder: 1, chapter: 3 },
    ]);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]!.fromChapter).toBe(1);
    expect(ranges[1]!.fromChapter).toBe(3);
  });

  it('책이 다르면 이어 붙이지 않는다 — 창세기 50장과 출애굽기 1장은 다른 덩이다', () => {
    const ranges = chapterRanges([
      { bookOrder: 1, chapter: 3 },
      { bookOrder: 19, chapter: 1 },
    ]);
    expect(ranges).toHaveLength(2);
  });

  it('순서가 섞여 들어와도 정경 순으로 정리한다', () => {
    const ranges = chapterRanges([
      { bookOrder: 19, chapter: 2 },
      { bookOrder: 1, chapter: 1 },
      { bookOrder: 19, chapter: 1 },
    ]);
    expect(ranges.map((r) => r.bookOrder)).toEqual([1, 19]);
    expect(ranges[1]!.toChapter).toBe(2);
  });

  it('같은 장이 두 번 들어와도 한 번만 센다', () => {
    const ranges = chapterRanges([
      { bookOrder: 1, chapter: 1 },
      { bookOrder: 1, chapter: 1 },
    ]);
    expect(ranges).toEqual([
      { bookOrder: 1, fromChapter: 1, fromVerse: null, toChapter: 1, toVerse: null },
    ]);
  });

  it('읽은 것이 없으면 빈 목록이다', () => {
    expect(chapterRanges([])).toEqual([]);
  });
});

describe('verseRanges — 절 단위로 읽은 것을 묶는다', () => {
  it('한 장 안에서 이어진 절을 묶는다', () => {
    const ranges = verseRanges(
      [
        { bookOrder: 19, chapter: 1, verse: 1 },
        { bookOrder: 19, chapter: 1, verse: 2 },
      ],
      lastVerseOf,
    );
    expect(ranges).toEqual([
      { bookOrder: 19, fromChapter: 1, fromVerse: 1, toChapter: 1, toVerse: 2 },
    ]);
  });

  it('장 끝까지 읽고 다음 장 1절로 이어지면 한 덩이다', () => {
    const ranges = verseRanges(
      [
        { bookOrder: 19, chapter: 1, verse: 2 },
        { bookOrder: 19, chapter: 1, verse: 3 },
        { bookOrder: 19, chapter: 2, verse: 1 },
      ],
      lastVerseOf,
    );
    expect(ranges).toEqual([
      { bookOrder: 19, fromChapter: 1, fromVerse: 2, toChapter: 2, toVerse: 1 },
    ]);
  });

  it('장 끝을 읽지 않았으면 다음 장과 잇지 않는다 — 건너뛴 절을 읽은 척하지 않는다', () => {
    const ranges = verseRanges(
      [
        { bookOrder: 19, chapter: 1, verse: 1 },
        { bookOrder: 19, chapter: 2, verse: 1 },
      ],
      lastVerseOf,
    );
    expect(ranges).toHaveLength(2);
  });

  it('절이 끊기면 덩이를 나눈다', () => {
    const ranges = verseRanges(
      [
        { bookOrder: 1, chapter: 1, verse: 1 },
        { bookOrder: 1, chapter: 1, verse: 3 },
      ],
      lastVerseOf,
    );
    expect(ranges).toHaveLength(2);
    expect(ranges[0]!.toVerse).toBe(1);
    expect(ranges[1]!.fromVerse).toBe(3);
  });

  it('절 수를 모르는 장은 다음 장과 잇지 않는다', () => {
    const ranges = verseRanges(
      [
        { bookOrder: 66, chapter: 1, verse: 1 },
        { bookOrder: 66, chapter: 2, verse: 1 },
      ],
      lastVerseOf,
    );
    expect(ranges).toHaveLength(2);
  });

  it('읽은 것이 없으면 빈 목록이다', () => {
    expect(verseRanges([], lastVerseOf)).toEqual([]);
  });
});
