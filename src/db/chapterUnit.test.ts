import {
  countVerseReads,
  getReadVerses,
  getReadingEntries,
  setChapterUnitRead,
  setVerseRead,
  setVersesRead,
} from './readingRepo';
import { withTransaction } from './driver';
import { BibleVersion } from '../types/bible';
import { SqliteDriver } from './driver';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';

let driver: SqliteDriver & { close(): void };
const U = 'user-1';
const V: BibleVersion = 'KRV';
/** 역본·회차를 묶은 장 좌표 — 이 파일의 테스트는 역본 하나만 다룬다 */
const ref = (bookOrder: number, chapter: number, cycle = 1) =>
  ({ userId: U, version: V, cycle, bookOrder, chapter }) as const;

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});
afterEach(() => driver.close());

function chapterRead(bookOrder: number, chapter: number): boolean {
  return getReadingEntries(driver, U, V).some(
    (e) => e.bookOrder === bookOrder && e.chapter === chapter && e.cycle === 1 && e.read,
  );
}

describe('setChapterUnitRead — 장 단위 체크', () => {
  it('장을 읽음으로 두면 그 장의 절이 모두 읽음이 된다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 31,
      read: true,
      now: 'T1',
    });
    expect(chapterRead(1, 1)).toBe(true);
    expect(countVerseReads(driver, ref(1, 1))).toBe(31);
    expect(getReadVerses(driver, ref(1, 1))[30]).toBe(31);
  });

  it('장을 해제하면 그 장의 절도 모두 해제된다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 31,
      read: true,
      now: 'T1',
    });
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 31,
      read: false,
      now: 'T2',
    });
    expect(chapterRead(1, 1)).toBe(false);
    expect(countVerseReads(driver, ref(1, 1))).toBe(0);
  });

  it('기준 절 수를 넘는 절이 기록돼 있어도 해제할 때 함께 지운다', () => {
    // 개역한글 누가복음 17장은 37절인데 완독 기준은 36절 — 37절 행이 남아 있을 수 있다
    setVerseRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 42,
      chapter: 17,
      verse: 37,
      read: true,
      now: 'T1',
    });
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 42,
      chapter: 17,
      verseCount: 36,
      read: false,
      now: 'T2',
    });
    expect(countVerseReads(driver, ref(42, 17))).toBe(0);
  });

  it('다른 장은 건드리지 않는다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 2,
      verseCount: 25,
      read: true,
      now: 'T1',
    });
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 31,
      read: false,
      now: 'T2',
    });
    expect(countVerseReads(driver, ref(1, 2))).toBe(25);
    expect(chapterRead(1, 2)).toBe(true);
  });

  it('같은 장을 두 번 체크해도 절 행이 늘지 않는다', () => {
    const input = {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 31,
      read: true,
      now: 'T1',
    };
    setChapterUnitRead(driver, input);
    setChapterUnitRead(driver, { ...input, now: 'T2' });
    expect(countVerseReads(driver, ref(1, 1))).toBe(31);
  });

  it('절 수가 0이면 장만 기록한다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 0,
      read: true,
      now: 'T1',
    });
    expect(chapterRead(1, 1)).toBe(true);
    expect(countVerseReads(driver, ref(1, 1))).toBe(0);
  });
});

describe('withTransaction', () => {
  it('성공하면 쓴 내용이 남는다', () => {
    withTransaction(driver, () => {
      setVerseRead(driver, {
        userId: U,
        version: V,
        cycle: 1,
        bookOrder: 1,
        chapter: 1,
        verse: 1,
        read: true,
        now: 'T1',
      });
    });
    expect(countVerseReads(driver, ref(1, 1))).toBe(1);
  });

  it('중간에 실패하면 전부 되돌린다', () => {
    expect(() =>
      withTransaction(driver, () => {
        setVerseRead(driver, {
          userId: U,
          version: V,
          cycle: 1,
          bookOrder: 1,
          chapter: 1,
          verse: 1,
          read: true,
          now: 'T1',
        });
        throw new Error('의도된 실패');
      }),
    ).toThrow('의도된 실패');
    expect(countVerseReads(driver, ref(1, 1))).toBe(0);
  });

  it('반환값을 그대로 넘겨준다', () => {
    expect(withTransaction(driver, () => 42)).toBe(42);
  });
});

describe('장 해제의 soft-delete 규약', () => {
  // verse_log는 아직 syncService가 다루지 않는다. dirty는 나중에 동기화에 올릴 때를 위한 표식이다.
  it('행을 지우지 않고 read=0 · dirty=1로 남긴다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 3,
      read: true,
      now: 'T1',
    });
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      verseCount: 3,
      read: false,
      now: 'T2',
    });
    const rows = driver.all<{ verse: number; read: number; dirty: number; read_at: string | null }>(
      'SELECT verse, read, dirty, read_at FROM verse_log WHERE user_id = ? AND book_order = 1 AND chapter = 1 ORDER BY verse',
      [U],
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.read).toBe(0);
      expect(row.dirty).toBe(1);
      expect(row.read_at).toBeNull();
    }
  });
});

describe('setVersesRead — 절 행 일괄 쓰기', () => {
  const base = { userId: U, version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'T1' };

  it('한 문장 한도를 넘는 길이도 모두 쓴다', () => {
    // 시편 119편(176절)은 문장 한도(90행)를 넘겨 여러 문장으로 나뉘어야 한다
    const verses = Array.from({ length: 176 }, (_v, i) => i + 1);
    setVersesRead(driver, { ...base, bookOrder: 19, chapter: 119 }, verses);
    expect(countVerseReads(driver, ref(19, 119))).toBe(176);
    expect(getReadVerses(driver, ref(19, 119))).toEqual(verses);
  });

  it('빈 목록이면 아무것도 쓰지 않는다', () => {
    setVersesRead(driver, base, []);
    expect(countVerseReads(driver, ref(1, 1))).toBe(0);
  });

  it('두 번 써도 행이 늘지 않고 시각만 갱신된다', () => {
    setVersesRead(driver, base, [1, 2, 3]);
    setVersesRead(driver, { ...base, now: 'T2' }, [1, 2, 3]);
    expect(countVerseReads(driver, ref(1, 1))).toBe(3);
    const rows = driver.all<{ read_at: string }>(
      'SELECT read_at FROM verse_log WHERE user_id = ? AND book_order = 1 AND chapter = 1',
      [U],
    );
    expect(rows.every((row) => row.read_at === 'T2')).toBe(true);
  });

  it('해제도 한 번에 적는다', () => {
    setVersesRead(driver, base, [1, 2, 3]);
    setVersesRead(driver, { ...base, read: false, now: 'T2' }, [1, 2, 3]);
    expect(countVerseReads(driver, ref(1, 1))).toBe(0);
  });

  it('장 단위 체크가 긴 장도 한 번에 채운다', () => {
    setChapterUnitRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 19,
      chapter: 119,
      verseCount: 176,
      read: true,
      now: 'T1',
    });
    expect(countVerseReads(driver, ref(19, 119))).toBe(176);
    expect(chapterRead(19, 119)).toBe(true);
  });
});
