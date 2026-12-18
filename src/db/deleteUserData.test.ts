import { setChapterNote, setVerseHighlight } from './noteRepo';
import { listQtEntries, saveQtEntry } from './qtRepo';
import { SqliteDriver } from './driver';
import {
  deleteUserData,
  getLastSynced,
  setChapterRead,
  setLastSynced,
  setVerseRead,
  upsertCycleState,
} from './readingRepo';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';
import { BibleVersion } from '../types/bible';

let driver: SqliteDriver & { close(): void };

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});

afterEach(() => {
  driver.close();
});

const V: BibleVersion = 'KRV';
const NOW = '2026-12-13T00:00:00Z';

/** 사용자 하나에게 여섯 표 전부를 채운다 — 탈퇴가 한 군데라도 빠뜨리면 드러나도록 */
function seed(userId: string): void {
  setChapterRead(driver, {
    userId,
    version: V,
    cycle: 1,
    bookOrder: 1,
    chapter: 1,
    read: true,
    now: NOW,
  });
  setVerseRead(driver, {
    userId,
    version: V,
    cycle: 1,
    bookOrder: 1,
    chapter: 1,
    verse: 1,
    read: true,
    now: NOW,
  });
  upsertCycleState(driver, userId, V, { currentCycle: 2, completedCycles: 1 }, NOW);
  setChapterNote(driver, {
    userId,
    bookOrder: 1,
    chapter: 1,
    verse: 0,
    body: '남기고 싶은 생각',
    now: NOW,
  });
  setVerseHighlight(driver, {
    userId,
    bookOrder: 1,
    chapter: 1,
    verse: 1,
    color: 'yellow',
    now: NOW,
  });
  saveQtEntry(driver, {
    userId,
    qtOn: '2026-12-13',
    verseRef: '시편 23:1',
    body: '오늘의 묵상',
    now: NOW,
  });
}

const TABLES = [
  'reading_log',
  'verse_log',
  'reading_cycle',
  'chapter_note',
  'verse_highlight',
] as const;

function rowsOf(userId: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    counts[table] =
      driver.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`, [userId])
        ?.n ?? 0;
  }
  return counts;
}

describe('deleteUserData', () => {
  it('지운 사용자의 행은 다섯 표에서 모두 사라진다', () => {
    seed('user-1');
    expect(rowsOf('user-1')).toEqual({
      reading_log: 1,
      verse_log: 1,
      reading_cycle: 1,
      chapter_note: 1,
      verse_highlight: 1,
    });

    deleteUserData(driver, 'user-1');

    expect(rowsOf('user-1')).toEqual({
      reading_log: 0,
      verse_log: 0,
      reading_cycle: 0,
      chapter_note: 0,
      verse_highlight: 0,
    });
  });

  it('같은 기기의 다른 사용자(게스트) 기록은 건드리지 않는다', () => {
    seed('user-1');
    seed('local');

    deleteUserData(driver, 'user-1');

    expect(rowsOf('local')).toEqual({
      reading_log: 1,
      verse_log: 1,
      reading_cycle: 1,
      chapter_note: 1,
      verse_highlight: 1,
    });
  });

  it('동기화 커서를 비운다 — 다음 계정이 옛 커서 뒤의 서버 이력만 받으면 안 된다', () => {
    seed('user-1');
    setLastSynced(driver, 'reading_log', NOW);
    setLastSynced(driver, 'chapter_note', NOW);

    deleteUserData(driver, 'user-1');

    expect(getLastSynced(driver, 'reading_log')).toBeNull();
    expect(getLastSynced(driver, 'chapter_note')).toBeNull();
  });

  it('본문 캐시는 계정 것이 아니므로 남긴다', () => {
    seed('user-1');
    driver.run(
      'INSERT INTO verse_cache (version, book_order, chapter, verse, text) VALUES (?, ?, ?, ?, ?)',
      [V, 1, 1, 1, '태초에'],
    );

    deleteUserData(driver, 'user-1');

    expect(driver.get<{ n: number }>('SELECT COUNT(*) AS n FROM verse_cache')?.n).toBe(1);
  });

  it('기록이 없는 사용자로 불러도 조용히 끝난다 (두 번 불러도 같다)', () => {
    seed('user-1');
    deleteUserData(driver, 'user-1');
    expect(() => deleteUserData(driver, 'user-1')).not.toThrow();
    expect(() => deleteUserData(driver, '없는-사용자')).not.toThrow();
  });
});

describe('deleteUserData — QT', () => {
  it('내 QT를 지운다', () => {
    seed('me');
    deleteUserData(driver, 'me');
    expect(listQtEntries(driver, 'me')).toEqual([]);
  });

  it('남의 QT는 건드리지 않는다', () => {
    seed('me');
    seed('other');
    deleteUserData(driver, 'me');
    expect(listQtEntries(driver, 'other')).toHaveLength(1);
  });
});
