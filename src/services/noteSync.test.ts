// 메모·하이라이트 동기화. 이 경로가 없으면 "폰을 바꿔도 메모가 남는다"가 거짓이 된다.

import { SqliteDriver } from '../db/driver';
import { NOTE_MAX_LENGTH } from '../domain/note';
import { initSchema } from '../db/schema';
import { createNodeSqliteDriver } from '../db/testing/nodeSqliteDriver';
import {
  getChapterHighlights,
  getChapterNote,
  listChapterNotes,
  setChapterNote,
  setVerseHighlight,
} from '../db/noteRepo';
import {
  getDirtyChapterNotes,
  getDirtyVerseHighlights,
  mergeRemoteChapterNote,
} from '../db/noteSyncRepo';
import { setChapterRead } from '../db/readingRepo';
import { createFakeRemote } from './testing/fakeRemote';
import { sync } from './syncService';

const U = 'user-1';
const GEN1 = { bookOrder: 1, chapter: 1, verse: 0 } as const;

function newDevice(): SqliteDriver & { close(): void } {
  const d = createNodeSqliteDriver();
  initSchema(d);
  return d;
}

function note(d: SqliteDriver, body: string, now: string): void {
  setChapterNote(d, { userId: U, ...GEN1, body, now });
}

function readNote(d: SqliteDriver): string | null {
  return getChapterNote(d, { userId: U, ...GEN1 });
}

describe('메모 동기화', () => {
  it('새 기기가 서버에서 메모를 받는다 — 폰을 바꾼 사용자가 보는 것', async () => {
    const remote = createFakeRemote();
    const old = newDevice();
    const fresh = newDevice();

    note(old, '하나님이 천지를 창조하시니라', 'T1');
    await sync(old, remote, U, 'T1');
    await sync(fresh, remote, U, 'T2');

    expect(readNote(fresh)).toBe('하나님이 천지를 창조하시니라');
    old.close();
    fresh.close();
  });

  it('하이라이트도 함께 넘어간다', async () => {
    const remote = createFakeRemote();
    const old = newDevice();
    const fresh = newDevice();

    setVerseHighlight(old, { userId: U, ...GEN1, verse: 3, color: 'yellow', now: 'T1' });
    await sync(old, remote, U, 'T1');
    await sync(fresh, remote, U, 'T2');

    expect(getChapterHighlights(fresh, { userId: U, ...GEN1 })).toEqual({ 3: 'yellow' });
    old.close();
    fresh.close();
  });

  it('올린 뒤에는 dirty가 남지 않는다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    note(d, '창조', 'T1');
    setVerseHighlight(d, { userId: U, ...GEN1, verse: 3, color: 'blue', now: 'T1' });
    const result = await sync(d, remote, U, 'T1');

    expect(result.notes.pushed).toBe(1);
    expect(result.highlights.pushed).toBe(1);
    expect(getDirtyChapterNotes(d, U)).toHaveLength(0);
    expect(getDirtyVerseHighlights(d, U)).toHaveLength(0);
    d.close();
  });

  it('커서가 전진해 같은 메모를 다시 받지 않는다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();

    note(a, '창조', 'T1');
    await sync(a, remote, U, 'T1');
    expect((await sync(b, remote, U, 'T2')).notes.pull.pulled).toBe(1);
    expect((await sync(b, remote, U, 'T3')).notes.pull.pulled).toBe(0);

    a.close();
    b.close();
  });
});

describe('메모 동기화 — 지우기', () => {
  it('한 기기에서 지운 메모가 다른 기기에서 되살아나지 않는다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();

    note(a, '창조', 'T1');
    await sync(a, remote, U, 'T1');
    await sync(b, remote, U, 'T2');
    expect(readNote(b)).toBe('창조');

    note(a, '', 'T3'); // 지움 (soft-delete)
    await sync(a, remote, U, 'T3');
    await sync(b, remote, U, 'T4');

    expect(readNote(b)).toBeNull();
    // 지운 메모의 글은 서버에도, 받은 기기에도 남지 않는다
    expect(remote.notes()[0]!.body).toBe('');
    expect(listChapterNotes(b, U)).toHaveLength(0);
    a.close();
    b.close();
  });

  it('뗀 하이라이트도 전파된다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();

    setVerseHighlight(a, { userId: U, ...GEN1, verse: 3, color: 'yellow', now: 'T1' });
    await sync(a, remote, U, 'T1');
    await sync(b, remote, U, 'T2');

    setVerseHighlight(a, { userId: U, ...GEN1, verse: 3, color: null, now: 'T3' });
    await sync(a, remote, U, 'T3');
    await sync(b, remote, U, 'T4');

    expect(getChapterHighlights(b, { userId: U, ...GEN1 })).toEqual({});
    a.close();
    b.close();
  });
});

describe('메모 동기화 — 충돌', () => {
  it('더 늦게 쓴 쪽이 이긴다', async () => {
    const remote = createFakeRemote();
    const a = newDevice();
    const b = newDevice();

    note(a, '먼저 쓴 글', 'T1');
    await sync(a, remote, U, 'T1');
    note(b, '나중에 쓴 글', 'T2');
    await sync(b, remote, U, 'T2');
    await sync(a, remote, U, 'T3');

    expect(readNote(a)).toBe('나중에 쓴 글');
    a.close();
    b.close();
  });

  it('서버 판이 더 과거면 로컬 글을 덮지 않는다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    remote.seedNotes([
      { userId: U, ...GEN1, body: '서버의 옛 글', deleted: false, updatedAt: 'T1' },
    ]);
    note(d, '내가 방금 쓴 글', 'T5');
    await sync(d, remote, U, 'T5');

    expect(readNote(d)).toBe('내가 방금 쓴 글');
    d.close();
  });

  it('아직 못 올린 로컬 메모는 더 새 서버 판도 덮지 못한다', () => {
    // 오프라인에서 쓴 글이 올라가기 전에 pull이 돌면, 그 글은 어디에도 없이 사라진다.
    // 그래서 머지는 dirty=1 행을 건드리지 않는다 — 다음 push가 먼저다.
    const d = newDevice();
    note(d, '오프라인에서 쓴 글', 'T1');

    const result = mergeRemoteChapterNote(d, {
      userId: U,
      ...GEN1,
      body: '서버 글',
      deleted: false,
      updatedAt: 'T9',
    });

    expect(result).toBe('skipped');
    expect(readNote(d)).toBe('오프라인에서 쓴 글');
    expect(getDirtyChapterNotes(d, U)).toHaveLength(1);
    d.close();
  });

  it('시각이 같으면 내용이 있는 쪽이 이긴다 — 글을 잃는 쪽이 더 아프다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    note(d, '지운 자리', 'T1');
    note(d, '', 'T1'); // 같은 시각에 지움
    await sync(d, remote, U, 'T1');
    // 서버에 같은 시각의 "글 있는" 판이 들어온다
    remote.seedNotes([
      { userId: U, ...GEN1, body: '다른 기기의 글', deleted: false, updatedAt: 'T1' },
    ]);
    // 커서를 비워 그 행을 다시 받게 한다
    d.run('DELETE FROM sync_meta');
    await sync(d, remote, U, 'T2');

    expect(readNote(d)).toBe('다른 기기의 글');
    d.close();
  });
});

describe('메모 동기화 — 서버 값을 그대로 믿지 않는다', () => {
  it('상한을 넘는 본문은 받을 때 자른다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    remote.seedNotes([
      {
        userId: U,
        ...GEN1,
        body: 'ㄱ'.repeat(NOTE_MAX_LENGTH + 500),
        deleted: false,
        updatedAt: 'T1',
      },
    ]);
    await sync(d, remote, U, 'T1');

    expect(readNote(d)).toHaveLength(NOTE_MAX_LENGTH);
    d.close();
  });

  it('빈 본문은 지운 메모로 읽는다 — deleted를 못 세운 서버 행도', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    remote.seedNotes([{ userId: U, ...GEN1, body: '   ', deleted: false, updatedAt: 'T1' }]);
    await sync(d, remote, U, 'T1');

    expect(readNote(d)).toBeNull();
    d.close();
  });

  it('팔레트 밖 색은 보관하되 화면에는 넣지 않는다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    // 색을 더한 다음 판이 올린 행 — 버리면 그 기기의 하이라이트가 사라진다
    remote.seedHighlights([
      { userId: U, ...GEN1, verse: 3, color: 'turquoise', deleted: false, updatedAt: 'T1' },
    ]);
    await sync(d, remote, U, 'T1');

    expect(getChapterHighlights(d, { userId: U, ...GEN1 })).toEqual({});
    const stored = d.get<{ color: string }>('SELECT color FROM verse_highlight WHERE verse = 3');
    expect(stored?.color).toBe('turquoise');
    d.close();
  });
});

describe('메모 동기화 — 실패 범위', () => {
  it('메모가 터져도 읽음 기록은 이미 올라가 있다', async () => {
    const remote = createFakeRemote();
    const d = newDevice();

    setChapterRead(d, { userId: U, version: 'KRV', cycle: 1, ...GEN1, read: true, now: 'T1' });
    note(d, '창조', 'T1');

    const broken = {
      ...remote,
      pushChapterNotes: async () => {
        throw new Error('notes table missing');
      },
    };
    await expect(sync(d, broken, U, 'T1')).rejects.toThrow('notes table missing');

    expect(remote.rows()).toHaveLength(1); // 진도는 서버에 있다
    expect(getDirtyChapterNotes(d, U)).toHaveLength(1); // 메모는 다음 동기화를 기다린다
    d.close();
  });
});
