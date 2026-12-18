import type { BibleBook } from '../types/bible';
import { yearReport, type ReadEvent } from './yearReport';

/** 표를 읽기 쉽게 — 실제 66권 대신 작은 성경으로 규칙만 고정한다 */
const BOOKS = [
  { order: 1, chapterCount: 3 },
  { order: 2, chapterCount: 2 },
  { order: 40, chapterCount: 1 },
] as unknown as BibleBook[];

const ev = (date: string, bookOrder: number, chapter: number, version = 'KRV'): ReadEvent =>
  ({ date, bookOrder, chapter, version }) as ReadEvent;

describe('yearReport — 한 해의 읽기를 센다', () => {
  it('counts chapters and the days they were read on', () => {
    const r = yearReport(
      [ev('2026-01-02', 1, 1), ev('2026-01-02', 1, 2), ev('2026-03-05', 1, 3)],
      BOOKS,
      2026,
    );
    expect(r.chapters).toBe(3);
    expect(r.activeDays).toBe(2);
  });

  it('leaves out other years — 리포트는 그 해만 말한다', () => {
    const r = yearReport(
      [ev('2025-12-31', 1, 1), ev('2026-01-01', 1, 2), ev('2027-01-01', 1, 3)],
      BOOKS,
      2026,
    );
    expect(r.chapters).toBe(1);
    expect(r.firstDate).toBe('2026-01-01');
    expect(r.lastDate).toBe('2026-01-01');
  });

  it('is empty, not broken, for a year with no reading', () => {
    const r = yearReport([], BOOKS, 2026);
    expect(r.chapters).toBe(0);
    expect(r.activeDays).toBe(0);
    expect(r.longestStreak).toBe(0);
    expect(r.booksFinished).toEqual([]);
    expect(r.firstDate).toBeNull();
    expect(r.lastDate).toBeNull();
    expect(r.busiestMonth).toBeNull();
    expect(r.perActiveDay).toBe(0);
  });

  it('counts the longest run of consecutive days', () => {
    const r = yearReport(
      [
        ev('2026-02-01', 1, 1),
        ev('2026-02-02', 1, 2),
        ev('2026-02-03', 1, 3),
        // 하루 비었다 — 여기서 끊긴다
        ev('2026-02-05', 2, 1),
        ev('2026-02-06', 2, 2),
      ],
      BOOKS,
      2026,
    );
    expect(r.longestStreak).toBe(3);
  });

  it('counts a streak across a month boundary', () => {
    const r = yearReport([ev('2026-01-31', 1, 1), ev('2026-02-01', 1, 2)], BOOKS, 2026);
    expect(r.longestStreak).toBe(2);
  });

  it('does not count a streak reaching in from the previous year', () => {
    // 2025-12-31은 그 해의 기록이다 — 2026 리포트의 연속 기록에 끼워 넣지 않는다
    const r = yearReport([ev('2025-12-31', 1, 1), ev('2026-01-01', 1, 2)], BOOKS, 2026);
    expect(r.longestStreak).toBe(1);
  });

  it('counts several reads on one day as one active day', () => {
    const r = yearReport(
      [ev('2026-05-05', 1, 1), ev('2026-05-05', 1, 2), ev('2026-05-05', 1, 3)],
      BOOKS,
      2026,
    );
    expect(r.activeDays).toBe(1);
    expect(r.longestStreak).toBe(1);
    expect(r.perActiveDay).toBe(3);
  });

  it('names the busiest month', () => {
    const r = yearReport(
      [
        ev('2026-01-01', 1, 1),
        ev('2026-04-01', 1, 2),
        ev('2026-04-02', 1, 3),
        ev('2026-04-03', 2, 1),
      ],
      BOOKS,
      2026,
    );
    expect(r.busiestMonth).toEqual({ month: 4, chapters: 3 });
  });

  it('breaks the tie for busiest month toward the earlier one', () => {
    const r = yearReport([ev('2026-02-01', 1, 1), ev('2026-09-01', 1, 2)], BOOKS, 2026);
    expect(r.busiestMonth).toEqual({ month: 2, chapters: 1 });
  });

  it('lists books whose every chapter was read that year', () => {
    const r = yearReport(
      [
        ev('2026-01-01', 1, 1),
        ev('2026-01-02', 1, 2),
        ev('2026-01-03', 1, 3),
        ev('2026-01-04', 2, 1),
      ],
      BOOKS,
      2026,
    );
    expect(r.booksFinished).toEqual([1]);
  });

  it('counts a book finished even when its chapters came from two versions', () => {
    // 리포트는 "그 해에 그 장을 읽었는가"를 센다 — 역본을 가리면 두 역본을 섞어 읽은
    // 사람의 한 해가 통째로 비어 보인다 (읽음 기록 자체는 역본별로 남아 있다)
    const r = yearReport(
      [ev('2026-01-01', 2, 1, 'KRV'), ev('2026-01-02', 2, 2, 'WEB')],
      BOOKS,
      2026,
    );
    expect(r.booksFinished).toEqual([2]);
  });

  it('counts the same chapter read twice as two chapters but one book pass', () => {
    const r = yearReport(
      [ev('2026-01-01', 40, 1, 'KRV'), ev('2026-06-01', 40, 1, 'WEB')],
      BOOKS,
      2026,
    );
    expect(r.chapters).toBe(2);
    expect(r.booksFinished).toEqual([40]);
  });

  it('reports what each version contributed, busiest first', () => {
    const r = yearReport(
      [ev('2026-01-01', 1, 1, 'WEB'), ev('2026-01-02', 1, 2, 'KRV'), ev('2026-01-03', 1, 3, 'KRV')],
      BOOKS,
      2026,
    );
    expect(r.byVersion).toEqual([
      { version: 'KRV', chapters: 2 },
      { version: 'WEB', chapters: 1 },
    ]);
  });

  it('ignores a row whose date is unusable instead of throwing', () => {
    const r = yearReport(
      [ev('', 1, 1), ev('2026-13-45', 1, 2), ev('nope', 1, 3), ev('2026-07-07', 1, 1)],
      BOOKS,
      2026,
    );
    expect(r.chapters).toBe(1);
    expect(r.activeDays).toBe(1);
  });

  it('ignores a chapter outside the book — 저장값이 깨진 경우', () => {
    const r = yearReport([ev('2026-01-01', 1, 99), ev('2026-01-01', 99, 1)], BOOKS, 2026);
    expect(r.chapters).toBe(0);
  });

  it('rounds the per-active-day average to one decimal', () => {
    const r = yearReport(
      [ev('2026-01-01', 1, 1), ev('2026-01-01', 1, 2), ev('2026-01-02', 1, 3)],
      BOOKS,
      2026,
    );
    expect(r.perActiveDay).toBe(1.5);
  });
});
