import { BibleVersion } from '../types/bible';
import { SqliteDriver } from './driver';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';
import {
  getReadingEntries,
  markReadingLogsSynced,
  naturalKey,
  reassignUser,
  setChapterRead,
  setVerseRead,
  verseKey,
} from './readingRepo';
import {
  chapterNoteKey,
  getChapterHighlights,
  getChapterNote,
  setChapterNote,
  setVerseHighlight,
  verseHighlightKey,
} from './noteRepo';

let driver: SqliteDriver & { close(): void };
const V: BibleVersion = 'KRV';
beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});
afterEach(() => driver.close());

describe('reassignUser (게스트 → 계정 이관)', () => {
  it('moves local rows to the new user and marks them dirty', () => {
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'T1' });
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 2, read: true, now: 'T1' });
    markReadingLogsSynced(driver, []); // no-op

    reassignUser(driver, 'local', 'uid-123');

    expect(getReadingEntries(driver, 'local', V)).toHaveLength(0);
    const moved = getReadingEntries(driver, 'uid-123', V);
    expect(moved).toHaveLength(2);
    const dirty = driver.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM reading_log WHERE user_id = ? AND dirty = 1',
      ['uid-123'],
    );
    expect(dirty[0]!.n).toBe(2);
  });

  it('on conflict keeps the existing account row and drops the local one', () => {
    // account already has Genesis 1 read
    setChapterRead(driver, { userId: 'uid-123', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'ACCT' });
    // guest also touched Genesis 1 (unread) + Genesis 2
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: false, now: 'GUEST' });
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 2, read: true, now: 'GUEST' });

    reassignUser(driver, 'local', 'uid-123');

    expect(getReadingEntries(driver, 'local', V)).toHaveLength(0);
    const acct = getReadingEntries(driver, 'uid-123', V);
    expect(acct).toHaveLength(2); // Gen1 (kept account) + Gen2 (moved)
    const gen1 = acct.find((e) => e.chapter === 1)!;
    expect(gen1.read).toBe(true); // account's value preserved, not overwritten by guest
  });
});

describe('reassignUser (메모와 하이라이트)', () => {
  it('carries chapter notes and verse highlights to the account', () => {
    // 게스트로 메모를 쓰다 로그인하면 그 메모가 눈앞에서 사라지면 안 된다
    setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '창조', now: 'T1' });
    setVerseHighlight(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 3, color: 'yellow', now: 'T1' });

    reassignUser(driver, 'local', 'uid-123');

    expect(getChapterNote(driver, { userId: 'uid-123', bookOrder: 1, chapter: 1, verse: 0 })).toBe('창조');
    expect(getChapterHighlights(driver, { userId: 'uid-123', bookOrder: 1, chapter: 1 })).toEqual({ 3: 'yellow' });
    expect(getChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0 })).toBeNull();
  });

  it('marks the moved notes dirty so the next sync uploads them', () => {
    setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '창조', now: 'T1' });
    // 이미 동기화된 것처럼 꾸며 두고(dirty=0) 이관이 다시 세우는지 본다
    driver.run('UPDATE chapter_note SET dirty = 0');

    reassignUser(driver, 'local', 'uid-123');

    const row = driver.get<{ dirty: number }>('SELECT dirty FROM chapter_note WHERE user_id = ?', ['uid-123']);
    expect(row?.dirty).toBe(1);
  });

  it('on conflict keeps the account note and drops the guest one', () => {
    setChapterNote(driver, { userId: 'uid-123', bookOrder: 1, chapter: 1, verse: 0, body: '계정 메모', now: 'ACCT' });
    setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '게스트 메모', now: 'GUEST' });

    reassignUser(driver, 'local', 'uid-123');

    expect(getChapterNote(driver, { userId: 'uid-123', bookOrder: 1, chapter: 1, verse: 0 })).toBe('계정 메모');
    expect(getChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0 })).toBeNull();
  });
});

describe('reassignUser (행 id)', () => {
  it('rebuilds every id with the new owner — 키 함수가 내는 값과 같아야 한다', () => {
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'T1' });
    setVerseRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, verse: 3, read: true, now: 'T1' });
    setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '창조', now: 'T1' });
    setVerseHighlight(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 3, color: 'yellow', now: 'T1' });

    reassignUser(driver, 'local', 'uid-123');

    const id = (table: string): string | undefined =>
      driver.get<{ id: string }>(`SELECT id FROM ${table} WHERE user_id = ?`, ['uid-123'])?.id;
    expect(id('reading_log')).toBe(naturalKey('uid-123', V, 1, 1, 1));
    expect(id('verse_log')).toBe(verseKey('uid-123', V, 1, 1, 1, 3));
    expect(id('chapter_note')).toBe(chapterNoteKey('uid-123', 1, 1, 0));
    expect(id('verse_highlight')).toBe(verseHighlightKey('uid-123', 1, 1, 3));
  });

  it('lets the guest write the same chapter again after a sign-out', () => {
    // 옛 id('local:...')가 그대로 남아 있으면 이 쓰기가 PRIMARY KEY 위반으로 터진다
    setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'T1' });
    setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '창조', now: 'T1' });

    reassignUser(driver, 'local', 'uid-123');

    expect(() => {
      setChapterRead(driver, { userId: 'local', version: V, cycle: 1, bookOrder: 1, chapter: 1, read: true, now: 'T2' });
      setChapterNote(driver, { userId: 'local', bookOrder: 1, chapter: 1, verse: 0, body: '다시', now: 'T2' });
    }).not.toThrow();
    expect(getReadingEntries(driver, 'local', V)).toHaveLength(1);
    expect(getChapterNote(driver, { userId: 'uid-123', bookOrder: 1, chapter: 1, verse: 0 })).toBe('창조');
  });
});
