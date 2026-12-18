import { allBookProgress, bookProgress, progressSummary } from './progress';
import { ReadingLogEntry, TOTAL_CHAPTERS } from '../types/bible';

const entry = (bookOrder: number, chapter: number, cycle = 1, read = true): ReadingLogEntry => ({
  bookOrder,
  chapter,
  cycle,
  read,
});

describe('progressSummary (현재 회차 기준)', () => {
  it('counts distinct read chapters and OT/NT split', () => {
    const entries = [entry(1, 1), entry(1, 2), entry(40, 1)]; // 2 OT + 1 NT
    const p = progressSummary(entries, 1);
    expect(p.total).toBe(TOTAL_CHAPTERS);
    expect(p.read).toBe(3);
    expect(p.otRead).toBe(2);
    expect(p.ntRead).toBe(1);
    expect(p.percent).toBeCloseTo(3 / TOTAL_CHAPTERS);
  });

  it('ignores entries from other cycles (DM-6)', () => {
    const entries = [entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 2)];
    expect(progressSummary(entries, 1).read).toBe(1);
    expect(progressSummary(entries, 2).read).toBe(2);
  });

  it('dedupes repeated chapter and excludes read=false', () => {
    const entries = [entry(1, 1), entry(1, 1), entry(1, 2, 1, false)];
    expect(progressSummary(entries, 1).read).toBe(1);
  });

  it('never exceeds 100% even with many cycles present', () => {
    const entries: ReadingLogEntry[] = [];
    for (let c = 1; c <= 3; c++) entries.push(entry(1, 1, c));
    expect(progressSummary(entries, 1).percent).toBeLessThanOrEqual(1);
  });
});

describe('bookProgress', () => {
  it('computes per-book read/total/percent for the cycle', () => {
    const entries = [entry(1, 1), entry(1, 2), entry(2, 1)];
    const bp = bookProgress(entries, 1, 1, 50); // Genesis 50 chapters
    expect(bp.read).toBe(2);
    expect(bp.total).toBe(50);
    expect(bp.percent).toBeCloseTo(2 / 50);
  });
});

describe('allBookProgress (한 번만 훑는 권별 진도)', () => {
  // 전체보기는 66권을 한 화면에 그린다. bookProgress를 권마다 부르면 기록을 66번 훑는다.
  const book = (order: number, chapterCount: number) =>
    ({ order, chapterCount }) as unknown as Parameters<typeof allBookProgress>[2][number];

  it('책마다 읽은 장 수를 센다', () => {
    const entries = [entry(1, 1), entry(1, 2), entry(2, 1)];
    const got = allBookProgress(entries, 1, [book(1, 50), book(2, 40)]);
    expect(got.get(1)).toEqual({ bookOrder: 1, read: 2, total: 50, percent: 2 / 50 });
    expect(got.get(2)?.read).toBe(1);
  });

  it('한 장도 안 읽은 책도 0으로 들어 있다', () => {
    // 화면이 66권을 다 그리므로, 빠진 책이 있으면 그 줄만 진도가 비어 보인다
    const got = allBookProgress([], 1, [book(1, 50)]);
    expect(got.get(1)).toEqual({ bookOrder: 1, read: 0, total: 50, percent: 0 });
  });

  it('다른 회차의 기록은 세지 않는다', () => {
    const entries = [entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 2)];
    expect(allBookProgress(entries, 1, [book(1, 50)]).get(1)?.read).toBe(1);
    expect(allBookProgress(entries, 2, [book(1, 50)]).get(1)?.read).toBe(2);
  });

  it('중복 기록은 한 번만 세고 read=false는 빼놓는다', () => {
    const entries = [entry(1, 1), entry(1, 1), entry(1, 2, 1, false)];
    expect(allBookProgress(entries, 1, [book(1, 50)]).get(1)?.read).toBe(1);
  });

  it('목록에 없는 책의 기록은 섞이지 않는다', () => {
    const entries = [entry(1, 1), entry(40, 1)];
    const got = allBookProgress(entries, 1, [book(1, 50)]);
    expect(got.size).toBe(1);
    expect(got.get(40)).toBeUndefined();
  });

  it('장이 0인 책은 100%가 되지 않는다', () => {
    expect(allBookProgress([], 1, [book(1, 0)]).get(1)?.percent).toBe(0);
  });

  it('권마다 bookProgress와 같은 값을 준다', () => {
    const entries = [entry(1, 1), entry(1, 7), entry(2, 3), entry(2, 4, 2)];
    const books = [book(1, 50), book(2, 40)];
    const got = allBookProgress(entries, 1, books);
    for (const b of books) {
      expect(got.get(b.order)).toEqual(bookProgress(entries, 1, b.order, b.chapterCount));
    }
  });
});
