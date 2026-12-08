// 역본별 읽음 기록 — 개역한글을 읽은 것과 WEB을 읽은 것은 서로 다른 읽음이다.

import { SqliteDriver } from './driver';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';
import {
  countReadInCycle,
  countVerseReads,
  getCycleState,
  getReadDates,
  getReadVerses,
  getReadingEntries,
  naturalKey,
  setChapterRead,
  setChapterUnitRead,
  setVerseRead,
  upsertCycleState,
  verseKey,
} from './readingRepo';

let driver: SqliteDriver & { close(): void };
const U = 'user-1';

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});
afterEach(() => driver.close());

const chapter = (version: 'KRV' | 'WEB', bookOrder = 1, ch = 1) =>
  ({ userId: U, version, cycle: 1, bookOrder, chapter: ch }) as const;

describe('장 읽음 — 역본별로 따로 쌓인다', () => {
  it('개역한글에서 읽은 장은 WEB에서는 안읽음이다', () => {
    setChapterRead(driver, { ...chapter('KRV'), read: true, now: 'T1' });

    expect(countReadInCycle(driver, { userId: U, version: 'KRV', cycle: 1 })).toBe(1);
    expect(countReadInCycle(driver, { userId: U, version: 'WEB', cycle: 1 })).toBe(0);
    expect(getReadingEntries(driver, U, 'KRV')).toHaveLength(1);
    expect(getReadingEntries(driver, U, 'WEB')).toHaveLength(0);
  });

  it('같은 장을 두 역본에서 읽으면 행이 둘로 남는다 (서로 덮어쓰지 않는다)', () => {
    setChapterRead(driver, { ...chapter('KRV'), read: true, now: 'T1' });
    setChapterRead(driver, { ...chapter('WEB'), read: true, now: 'T2' });

    expect(getReadingEntries(driver, U, 'KRV')[0]!.read).toBe(true);
    expect(getReadingEntries(driver, U, 'WEB')[0]!.read).toBe(true);
    const rows = driver.all<{ n: number }>('SELECT COUNT(*) AS n FROM reading_log');
    expect(rows[0]!.n).toBe(2);
  });

  it('한 역본에서 체크를 해제해도 다른 역본은 그대로다', () => {
    setChapterRead(driver, { ...chapter('KRV'), read: true, now: 'T1' });
    setChapterRead(driver, { ...chapter('WEB'), read: true, now: 'T1' });
    setChapterRead(driver, { ...chapter('KRV'), read: false, now: 'T2' });

    expect(countReadInCycle(driver, { userId: U, version: 'KRV', cycle: 1 })).toBe(0);
    expect(countReadInCycle(driver, { userId: U, version: 'WEB', cycle: 1 })).toBe(1);
  });

  it('naturalKey는 역본이 다르면 다른 키다', () => {
    expect(naturalKey(U, 'KRV', 1, 1, 1)).not.toBe(naturalKey(U, 'WEB', 1, 1, 1));
  });

  it('읽은 날짜(스트릭)는 역본을 가리지 않는다 — 무엇을 읽었든 그날 읽은 것이다', () => {
    setChapterRead(driver, { ...chapter('KRV'), read: true, now: '2026-06-20T08:00:00Z' });
    setChapterRead(driver, { ...chapter('WEB', 1, 2), read: true, now: '2026-06-21T08:00:00Z' });

    expect(getReadDates(driver, U)).toEqual(['2026-06-20', '2026-06-21']);
  });
});

describe('절 읽음 — 역본별로 따로 쌓인다', () => {
  it('개역한글 1절을 읽어도 WEB 1절은 안읽음이다', () => {
    setVerseRead(driver, { ...chapter('KRV'), verse: 1, read: true, now: 'T1' });

    expect(getReadVerses(driver, chapter('KRV'))).toEqual([1]);
    expect(getReadVerses(driver, chapter('WEB'))).toEqual([]);
    expect(countVerseReads(driver, chapter('KRV'))).toBe(1);
    expect(countVerseReads(driver, chapter('WEB'))).toBe(0);
  });

  it('verseKey는 역본이 다르면 다른 키다', () => {
    expect(verseKey(U, 'KRV', 1, 1, 1, 1)).not.toBe(verseKey(U, 'WEB', 1, 1, 1, 1));
  });

  it('장 단위 체크는 그 역본의 절만 채운다', () => {
    setChapterUnitRead(driver, { ...chapter('KRV'), verseCount: 5, read: true, now: 'T1' });

    expect(countVerseReads(driver, chapter('KRV'))).toBe(5);
    expect(countVerseReads(driver, chapter('WEB'))).toBe(0);
    expect(countReadInCycle(driver, { userId: U, version: 'WEB', cycle: 1 })).toBe(0);
  });

  it('장 단위 해제도 그 역본의 절만 지운다', () => {
    setChapterUnitRead(driver, { ...chapter('KRV'), verseCount: 5, read: true, now: 'T1' });
    setChapterUnitRead(driver, { ...chapter('WEB'), verseCount: 5, read: true, now: 'T1' });
    setChapterUnitRead(driver, { ...chapter('KRV'), verseCount: 5, read: false, now: 'T2' });

    expect(countVerseReads(driver, chapter('KRV'))).toBe(0);
    expect(countVerseReads(driver, chapter('WEB'))).toBe(5);
  });
});

describe('회차(N독)도 역본별이다', () => {
  it('처음에는 두 역본 모두 1회차', () => {
    expect(getCycleState(driver, U, 'KRV')).toEqual({ currentCycle: 1, completedCycles: 0 });
    expect(getCycleState(driver, U, 'WEB')).toEqual({ currentCycle: 1, completedCycles: 0 });
  });

  it('개역한글을 완독해 회차가 올라가도 WEB은 1회차에 머문다', () => {
    upsertCycleState(driver, U, 'KRV', { currentCycle: 2, completedCycles: 1 }, 'T1');

    expect(getCycleState(driver, U, 'KRV')).toEqual({ currentCycle: 2, completedCycles: 1 });
    expect(getCycleState(driver, U, 'WEB')).toEqual({ currentCycle: 1, completedCycles: 0 });
  });
});
