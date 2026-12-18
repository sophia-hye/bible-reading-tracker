import { BibleVersion } from '../types/bible';
import { SqliteDriver } from './driver';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';
import {
  countReadInCycle,
  getCycleState,
  getDirtyReadingLogs,
  getLastSynced,
  getReadDates,
  getReadingEntries,
  hasOtherUserReading,
  markReadingLogsSynced,
  mergeRemoteReadingLog,
  naturalKey,
  setChapterRead,
  setLastSynced,
  upsertCycleState,
} from './readingRepo';

let driver: SqliteDriver & { close(): void };

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});

afterEach(() => {
  driver.close();
});

const U = 'user-1';
const V: BibleVersion = 'KRV';
/** 역본·회차를 묶은 장 좌표 — 이 파일의 테스트는 역본 하나만 다룬다 */
const ref = (bookOrder: number, chapter: number, cycle = 1) =>
  ({ userId: U, version: V, cycle, bookOrder, chapter }) as const;

describe('setChapterRead — idempotent upsert', () => {
  it('checking the same chapter twice keeps a single row', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T00:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T01:00:00Z',
    });
    const entries = getReadingEntries(driver, U, V);
    expect(entries).toHaveLength(1);
    expect(countReadInCycle(driver, { userId: U, version: V, cycle: 1 })).toBe(1);
  });

  it('uncheck is a soft-delete (read=false, read_at=null, row kept)', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T00:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-06-20T02:00:00Z',
    });
    const entries = getReadingEntries(driver, U, V);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.read).toBe(false);
    expect(countReadInCycle(driver, { userId: U, version: V, cycle: 1 })).toBe(0);
    const row = driver.get<{ read_at: string | null }>(
      'SELECT read_at FROM reading_log WHERE id = ?',
      [naturalKey(U, V, 1, 1, 1)],
    );
    expect(row!.read_at).toBeNull();
  });

  it('separates the same chapter across cycles', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T00:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 2,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T00:00:00Z',
    });
    expect(getReadingEntries(driver, U, V)).toHaveLength(2);
    expect(countReadInCycle(driver, { userId: U, version: V, cycle: 1 })).toBe(1);
    expect(countReadInCycle(driver, { userId: U, version: V, cycle: 2 })).toBe(1);
  });
});

describe('dirty tracking & sync', () => {
  it('new writes are dirty; markSynced clears them', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 2,
      read: true,
      now: 'T1',
    });
    expect(getDirtyReadingLogs(driver, U)).toHaveLength(2);
    markReadingLogsSynced(driver, [
      { id: naturalKey(U, V, 1, 1, 1), updatedAt: 'T1' },
      { id: naturalKey(U, V, 1, 1, 2), updatedAt: 'T1' },
    ]);
    expect(getDirtyReadingLogs(driver, U)).toHaveLength(0);
  });
});

describe('hasOtherUserReading', () => {
  // 로그아웃하면 게스트로 돌아와 트래커가 텅 빈다. 기록은 계정 아래 그대로 있으므로
  // 화면이 "다시 로그인하면 돌아온다"고 말할 수 있어야 한다
  it('is false on a device that only ever had this user', () => {
    setChapterRead(driver, { ...ref(1, 1), read: true, now: '2026-06-20T00:00:00Z' });

    expect(hasOtherUserReading(driver, U)).toBe(false);
  });

  it('is true for the guest when a signed-in account read on this device', () => {
    setChapterRead(driver, { ...ref(1, 1), read: true, now: '2026-06-20T00:00:00Z' });

    expect(hasOtherUserReading(driver, 'local')).toBe(true);
  });

  it('ignores chapters that were unchecked - nothing is waiting to come back', () => {
    setChapterRead(driver, { ...ref(1, 1), read: false, now: '2026-06-20T00:00:00Z' });

    expect(hasOtherUserReading(driver, 'local')).toBe(false);
  });
});

describe('getReadDates', () => {
  it('returns distinct read dates (YYYY-MM-DD) from read_at', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T08:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 2,
      read: true,
      now: '2026-06-20T09:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 3,
      read: true,
      now: '2026-06-21T07:00:00Z',
    });
    expect(getReadDates(driver, U)).toEqual(['2026-06-20', '2026-06-21']);
  });

  it('excludes unread (soft-deleted) chapters', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T08:00:00Z',
    });
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-06-21T08:00:00Z',
    });
    expect(getReadDates(driver, U)).toEqual([]);
  });
});

describe('cycle state', () => {
  it('defaults to cycle 1 / 0 completed', () => {
    expect(getCycleState(driver, U, V)).toEqual({ currentCycle: 1, completedCycles: 0 });
  });

  it('upserts current/completed cycles', () => {
    upsertCycleState(driver, U, V, { currentCycle: 3, completedCycles: 2 }, 'T1');
    expect(getCycleState(driver, U, V)).toEqual({ currentCycle: 3, completedCycles: 2 });
  });
});

describe('sync_meta', () => {
  it('stores and reads last-synced cursor', () => {
    expect(getLastSynced(driver, 'reading_log')).toBeNull();
    setLastSynced(driver, 'reading_log', '2026-06-20T00:00:00Z');
    expect(getLastSynced(driver, 'reading_log')).toBe('2026-06-20T00:00:00Z');
  });
});

describe('mergeRemoteReadingLog — last-write-wins + dirty protection (§2.3)', () => {
  const remote = (over: Partial<Parameters<typeof mergeRemoteReadingLog>[1]> = {}) => ({
    userId: U,
    version: V,
    cycle: 1,
    bookOrder: 1,
    chapter: 1,
    read: true,
    readAt: 'R',
    updatedAt: '2026-06-20T05:00:00Z',
    ...over,
  });

  it('inserts when no local row exists (dirty=0)', () => {
    expect(mergeRemoteReadingLog(driver, remote())).toBe('inserted');
    expect(getDirtyReadingLogs(driver, U)).toHaveLength(0);
  });

  it('protects local dirty rows (skips remote)', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: 'T1',
    });
    expect(mergeRemoteReadingLog(driver, remote())).toBe('skipped');
    expect(getReadingEntries(driver, U, V)[0]!.read).toBe(false);
  });

  it('applies a newer remote over a synced local row', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-06-20T00:00:00Z',
    });
    markReadingLogsSynced(driver, [
      { id: naturalKey(U, V, 1, 1, 1), updatedAt: '2026-06-20T00:00:00Z' },
    ]);
    expect(
      mergeRemoteReadingLog(driver, remote({ read: true, updatedAt: '2026-06-20T06:00:00Z' })),
    ).toBe('updated');
    expect(getReadingEntries(driver, U, V)[0]!.read).toBe(true);
  });

  it('keeps older remote out (skipped)', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T09:00:00Z',
    });
    markReadingLogsSynced(driver, [
      { id: naturalKey(U, V, 1, 1, 1), updatedAt: '2026-06-20T09:00:00Z' },
    ]);
    expect(
      mergeRemoteReadingLog(driver, remote({ read: false, updatedAt: '2026-06-20T01:00:00Z' })),
    ).toBe('skipped');
    expect(getReadingEntries(driver, U, V)[0]!.read).toBe(true);
  });

  it('tiebreaker: equal timestamp, read=true wins', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-06-20T05:00:00Z',
    });
    markReadingLogsSynced(driver, [
      { id: naturalKey(U, V, 1, 1, 1), updatedAt: '2026-06-20T05:00:00Z' },
    ]);
    expect(
      mergeRemoteReadingLog(driver, remote({ read: true, updatedAt: '2026-06-20T05:00:00Z' })),
    ).toBe('updated');
    expect(getReadingEntries(driver, U, V)[0]!.read).toBe(true);
  });
});

describe('markReadingLogsSynced는 보낸 판만 지운다', () => {
  it('전송 중에 바뀐 행은 dirty로 남는다', () => {
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    // push가 네트워크를 기다리는 동안 사용자가 같은 장을 해제했다 (같은 id에 더 새 판)
    setChapterRead(driver, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: 'T2',
    });

    // 'T1' 판을 보냈다고 표시해도 'T2' 변경은 아직 안 보낸 것이다
    markReadingLogsSynced(driver, [{ id: naturalKey(U, V, 1, 1, 1), updatedAt: 'T1' }]);
    expect(getDirtyReadingLogs(driver, U)).toHaveLength(1);

    markReadingLogsSynced(driver, [{ id: naturalKey(U, V, 1, 1, 1), updatedAt: 'T2' }]);
    expect(getDirtyReadingLogs(driver, U)).toHaveLength(0);
  });
});
