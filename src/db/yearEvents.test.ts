import type { BibleVersion } from '../types/bible';
import { SqliteDriver } from './driver';
import { getReadEventsInYear, setChapterRead } from './readingRepo';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';

let driver: SqliteDriver & { close(): void };

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});

afterEach(() => {
  driver.close();
});

const U = 'user-1';
const read = (version: BibleVersion, bookOrder: number, chapter: number, now: string) =>
  setChapterRead(driver, { userId: U, version, cycle: 1, bookOrder, chapter, read: true, now });

describe('getReadEventsInYear', () => {
  it('returns the chapters read in that year, oldest first', () => {
    read('KRV', 1, 2, '2026-03-02T10:00:00.000Z');
    read('KRV', 1, 1, '2026-01-01T10:00:00.000Z');
    expect(getReadEventsInYear(driver, U, 2026)).toEqual([
      { date: '2026-01-01', version: 'KRV', bookOrder: 1, chapter: 1 },
      { date: '2026-03-02', version: 'KRV', bookOrder: 1, chapter: 2 },
    ]);
  });

  it('leaves out other years', () => {
    read('KRV', 1, 1, '2025-12-31T10:00:00.000Z');
    read('KRV', 1, 2, '2026-01-01T10:00:00.000Z');
    expect(getReadEventsInYear(driver, U, 2026).map((e) => e.chapter)).toEqual([2]);
  });

  it('keeps both versions — 리포트가 합산할 재료를 그대로 넘긴다', () => {
    read('KRV', 1, 1, '2026-01-01T10:00:00.000Z');
    read('WEB', 1, 1, '2026-01-02T10:00:00.000Z');
    expect(getReadEventsInYear(driver, U, 2026).map((e) => e.version)).toEqual(['KRV', 'WEB']);
  });

  it('leaves out a chapter that was unchecked again', () => {
    read('KRV', 1, 1, '2026-01-01T10:00:00.000Z');
    setChapterRead(driver, {
      userId: U,
      version: 'KRV',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-01-02T10:00:00.000Z',
    });
    expect(getReadEventsInYear(driver, U, 2026)).toEqual([]);
  });

  it('does not leak another user', () => {
    read('KRV', 1, 1, '2026-01-01T10:00:00.000Z');
    expect(getReadEventsInYear(driver, 'other', 2026)).toEqual([]);
  });
});
