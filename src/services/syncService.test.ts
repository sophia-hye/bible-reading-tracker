import { SqliteDriver } from '../db/driver';
import { BIBLE_VERSIONS, BibleVersion } from '../types/bible';
import { initSchema } from '../db/schema';
import { createNodeSqliteDriver } from '../db/testing/nodeSqliteDriver';
import {
  getCycleState,
  getDirtyReadingLogs,
  getReadingEntries,
  setChapterRead,
} from '../db/readingRepo';
import { createFakeRemote, readingLogOnlyRemote } from './testing/fakeRemote';
import { pull, pushDirty, recomputeCycleState, sync } from './syncService';
import { BIBLE_BOOKS } from '../data/bibleData';

const U = 'user-1';
const V: BibleVersion = 'KRV';

function newDevice(): SqliteDriver & { close(): void } {
  const d = createNodeSqliteDriver();
  initSchema(d);
  return d;
}

describe('pushDirty', () => {
  it('sends dirty rows and clears the dirty flag', async () => {
    const d = newDevice();
    const remote = createFakeRemote();
    setChapterRead(d, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    setChapterRead(d, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 2,
      read: true,
      now: 'T1',
    });

    expect(await pushDirty(d, remote, U)).toBe(2);
    expect(getDirtyReadingLogs(d, U)).toHaveLength(0);
    expect(remote.rows()).toHaveLength(2);
    expect(await pushDirty(d, remote, U)).toBe(0); // nothing left to push
    d.close();
  });
});

describe('multi-device round-trip', () => {
  it('device B pulls what device A pushed', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();

    setChapterRead(a, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    await pushDirty(a, remote, U);

    const res = await pull(b, remote, U);
    expect(res.pulled).toBe(1);
    expect(res.inserted).toBe(1);
    expect(getReadingEntries(b, U, V)).toHaveLength(1);
    expect(getReadingEntries(b, U, V)[0]!.read).toBe(true);

    a.close();
    b.close();
  });

  it('advances the sync cursor so a second pull gets nothing new', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();
    setChapterRead(a, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: '2026-06-20T01:00:00Z',
    });
    await pushDirty(a, remote, U);

    expect((await pull(b, remote, U)).pulled).toBe(1);
    expect((await pull(b, remote, U)).pulled).toBe(0);

    a.close();
    b.close();
  });

  it('protects local unsynced (dirty) edits during pull', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    // remote already has chapter read=true from another device
    remote.seed([
      {
        userId: U,
        version: V,
        cycle: 1,
        bookOrder: 1,
        chapter: 1,
        read: true,
        readAt: 'R',
        updatedAt: '2026-06-20T05:00:00Z',
      },
    ]);
    // local device A just unchecked it (dirty), newer is irrelevant — dirty must win
    setChapterRead(a, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: '2026-06-20T01:00:00Z',
    });

    const res = await pull(a, remote, U);
    expect(res.skipped).toBe(1);
    expect(getReadingEntries(a, U, V)[0]!.read).toBe(false); // local edit preserved
    a.close();
  });
});

describe('sync (push then pull then recompute)', () => {
  it('round-trips and recomputes cycle state', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    setChapterRead(a, {
      userId: U,
      version: V,
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });

    const result = await sync(a, remote, U, 'T2');
    expect(result.pushed).toBe(1);
    expect(getCycleState(a, U, V)).toEqual({ currentCycle: 1, completedCycles: 0 });
    a.close();
  });
});

describe('recomputeCycleState — full cycle advances to next', () => {
  it('marks 1 completed cycle and current cycle 2 after reading all 1189 chapters', () => {
    const d = newDevice();
    for (const book of BIBLE_BOOKS) {
      for (let ch = 1; ch <= book.chapterCount; ch++) {
        setChapterRead(d, {
          userId: U,
          version: V,
          cycle: 1,
          bookOrder: book.order,
          chapter: ch,
          read: true,
          now: 'T1',
        });
      }
    }
    recomputeCycleState(d, U, 'T2');
    expect(getCycleState(d, U, V)).toEqual({ currentCycle: 2, completedCycles: 1 });
    d.close();
  });
});

describe('동기화는 역본을 섞지 않는다', () => {
  it('같은 장을 두 역본에서 읽으면 서버에도 두 행으로 올라간다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    setChapterRead(a, {
      userId: U,
      version: 'KRV',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    setChapterRead(a, {
      userId: U,
      version: 'WEB',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });

    expect(await pushDirty(a, remote, U)).toBe(2);
    expect(
      remote
        .rows()
        .map((r) => r.version)
        .sort(),
    ).toEqual(['KRV', 'WEB']);
    a.close();
  });

  it('다른 기기에서 받아올 때도 역본이 보존된다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();
    setChapterRead(a, {
      userId: U,
      version: 'WEB',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });
    await pushDirty(a, remote, U);

    await pull(b, remote, U);
    expect(getReadingEntries(b, U, 'WEB')).toHaveLength(1);
    expect(getReadingEntries(b, U, 'KRV')).toHaveLength(0);

    a.close();
    b.close();
  });

  it('한 역본을 완독해도 다른 역본의 회차는 올라가지 않는다', () => {
    const d = newDevice();
    for (const book of BIBLE_BOOKS) {
      for (let ch = 1; ch <= book.chapterCount; ch++) {
        setChapterRead(d, {
          userId: U,
          version: 'KRV',
          cycle: 1,
          bookOrder: book.order,
          chapter: ch,
          read: true,
          now: 'T1',
        });
      }
    }
    setChapterRead(d, {
      userId: U,
      version: 'WEB',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });

    recomputeCycleState(d, U, 'T2');

    expect(getCycleState(d, U, 'KRV')).toEqual({ currentCycle: 2, completedCycles: 1 });
    expect(getCycleState(d, U, 'WEB')).toEqual({ currentCycle: 1, completedCycles: 0 });
    d.close();
  });

  it('읽은 적 없는 역본에는 회차 행을 만들지 않는다', () => {
    const d = newDevice();
    setChapterRead(d, {
      userId: U,
      version: 'KRV',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T1',
    });

    recomputeCycleState(d, U, 'T2');

    const rows = d.all<{ version: string }>('SELECT version FROM reading_cycle');
    expect(rows.map((r) => r.version)).toEqual(['KRV']);
    // 그래도 모든 역본을 물어볼 수 있다 — 없으면 기본값
    for (const version of BIBLE_VERSIONS)
      expect(getCycleState(d, U, version).currentCycle).toBeGreaterThan(0);
    d.close();
  });
});

describe('pushDirty는 밀린 행을 나눠 보낸다', () => {
  /** 한 역본에 chapters개의 장을 읽음으로 기록 (창세기 50장 → 출애굽기…로 이어짐) */
  function readChapters(d: SqliteDriver, chapters: number): void {
    let left = chapters;
    for (const b of BIBLE_BOOKS) {
      for (let ch = 1; ch <= b.chapterCount && left > 0; ch++, left--) {
        setChapterRead(d, {
          userId: U,
          version: V,
          cycle: 1,
          bookOrder: b.order,
          chapter: ch,
          read: true,
          now: 'T1',
        });
      }
      if (left === 0) break;
    }
  }

  it('450행을 200행 묶음 3번으로 보낸다', async () => {
    const d = newDevice();
    const remote = createFakeRemote();
    const sizes: number[] = [];
    const push = remote.pushReadingLogs.bind(remote);
    remote.pushReadingLogs = async (rows) => {
      sizes.push(rows.length);
      await push(rows);
    };
    readChapters(d, 450);

    expect(await pushDirty(d, remote, U)).toBe(450);
    expect(sizes).toEqual([200, 200, 50]);
    expect(getDirtyReadingLogs(d, U)).toHaveLength(0);
    expect(remote.rows()).toHaveLength(450);
    d.close();
  });

  it('두 번째 묶음에서 끊겨도 첫 묶음은 보낸 것으로 남는다', async () => {
    const d = newDevice();
    const remote = createFakeRemote();
    let calls = 0;
    const push = remote.pushReadingLogs.bind(remote);
    remote.pushReadingLogs = async (rows) => {
      calls += 1;
      if (calls === 2) throw new Error('network down');
      await push(rows);
    };
    readChapters(d, 300);

    await expect(pushDirty(d, remote, U)).rejects.toThrow('network down');
    // 남은 100행만 다시 보낸다 — 이미 올라간 200행을 또 밀어 올리지 않는다
    expect(getDirtyReadingLogs(d, U)).toHaveLength(100);
    d.close();
  });
});

describe('pull 커서는 건너뛴 행 뒤로도 전진한다', () => {
  it('모르는 역본 행만 온 묶음에서도 커서가 멈추지 않는다', async () => {
    const d = newDevice();
    const seen: (string | null)[] = [];
    // 아는 역본이 아닌 행은 어댑터가 버리고(rows 비어 있음) 커서 값만 알려 준다
    const remote = readingLogOnlyRemote({
      async pushReadingLogs(): Promise<void> {},
      async pullReadingLogs(_userId: string, since: string | null) {
        seen.push(since);
        return { rows: [], maxUpdatedAt: '2026-05-01T00:00:00Z' };
      },
    });

    expect((await pull(d, remote, U)).pulled).toBe(0);
    await pull(d, remote, U);
    // 두 번째 호출은 첫 묶음 뒤에서 시작한다 — 같은 이력을 다시 받지 않는다
    expect(seen).toEqual([null, '2026-05-01T00:00:00Z']);
    d.close();
  });

  it('서버가 알려 준 값이 커서보다 과거면 커서를 되돌리지 않는다', async () => {
    const d = newDevice();
    const seen: (string | null)[] = [];
    let maxUpdatedAt = '2026-05-01T00:00:00Z';
    const remote = readingLogOnlyRemote({
      async pushReadingLogs(): Promise<void> {},
      async pullReadingLogs(_userId: string, since: string | null) {
        seen.push(since);
        return { rows: [], maxUpdatedAt };
      },
    });

    await pull(d, remote, U);
    maxUpdatedAt = '2026-01-01T00:00:00Z';
    await pull(d, remote, U);
    await pull(d, remote, U);
    expect(seen[2]).toBe('2026-05-01T00:00:00Z');
    d.close();
  });
});
