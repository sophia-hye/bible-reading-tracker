// 스키마 마이그레이션 — 역본 차원을 들여올 때 기존 기록이 사라지지 않아야 한다.

import { SCHEMA_VERSION, claimLegacyVersion, initSchema, schemaVersion } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';
import {
  countReadInCycle,
  countVerseReads,
  getCycleState,
  getReadingEntries,
  getReadVerses,
  setChapterRead,
} from './readingRepo';
import { BIBLE_BOOKS } from '../data/bibleData';
import { progressSummary } from '../domain/progress';
import { SqliteDriver } from './driver';

/**
 * 1.0.x까지 설치본에 있던 스키마 — 역본 차원이 없다.
 * 마이그레이션이 실제 구형 DB를 다루는지 보려면 이 모양에서 출발해야 한다.
 */
const V1_SQL = `
CREATE TABLE reading_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  cycle INTEGER NOT NULL DEFAULT 1,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 1,
  read_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, cycle, book_order, chapter)
);
CREATE TABLE verse_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  cycle INTEGER NOT NULL DEFAULT 1,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 1,
  read_at TEXT,
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, cycle, book_order, chapter, verse)
);
CREATE TABLE reading_cycle (
  user_id TEXT PRIMARY KEY,
  current_cycle INTEGER NOT NULL DEFAULT 1,
  completed_cycles INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1
);
`;

const U = 'user-1';

let driver: SqliteDriver & { close(): void };

/** 구형 DB에 기록이 들어 있는 상태를 만든다 */
function legacyDb(): void {
  driver.exec(V1_SQL);
  driver.run(
    `INSERT INTO reading_log (id, user_id, cycle, book_order, chapter, read, read_at, source, updated_at, dirty)
     VALUES ('user-1:1:1:1', 'user-1', 1, 1, 1, 1, '2026-06-20T08:00:00Z', 'manual', '2026-06-20T08:00:00Z', 0)`,
  );
  driver.run(
    `INSERT INTO verse_log (id, user_id, cycle, book_order, chapter, verse, read, read_at, updated_at, dirty)
     VALUES ('user-1:1:1:1:1', 'user-1', 1, 1, 1, 1, 1, '2026-06-20T08:00:00Z', '2026-06-20T08:00:00Z', 0)`,
  );
  driver.run(
    `INSERT INTO reading_cycle (user_id, current_cycle, completed_cycles, updated_at, dirty)
     VALUES ('user-1', 2, 1, '2026-06-20T08:00:00Z', 0)`,
  );
}

beforeEach(() => {
  driver = createNodeSqliteDriver();
});
afterEach(() => driver.close());

describe('새 설치', () => {
  it('최신 스키마 버전으로 시작한다', () => {
    initSchema(driver);
    expect(schemaVersion(driver)).toBe(SCHEMA_VERSION);
  });

  it('두 번 호출해도 안전하다 (멱등)', () => {
    initSchema(driver);
    initSchema(driver);
    expect(schemaVersion(driver)).toBe(SCHEMA_VERSION);
  });
});

describe('구형 DB 마이그레이션', () => {
  it('기존 행을 잃지 않고 역본 미정(공백)으로 넘긴다', () => {
    legacyDb();
    initSchema(driver);

    expect(schemaVersion(driver)).toBe(SCHEMA_VERSION);
    const logs = driver.all<{ version: string; dirty: number }>(
      'SELECT version, dirty FROM reading_log',
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]!.version).toBe('');
    // 이미 서버에 올라간 행을 다시 dirty로 만들지 않는다 (불필요한 재업로드)
    expect(logs[0]!.dirty).toBe(0);
    expect(driver.all('SELECT * FROM verse_log')).toHaveLength(1);
    expect(driver.all('SELECT * FROM reading_cycle')).toHaveLength(1);
  });

  it('claimLegacyVersion이 그 기록을 고른 역본 것으로 확정한다', () => {
    legacyDb();
    initSchema(driver);

    expect(claimLegacyVersion(driver, 'WEB')).toBe(3);

    expect(getReadingEntries(driver, U, 'WEB')).toHaveLength(1);
    expect(getReadingEntries(driver, U, 'KRV')).toHaveLength(0);
    expect(
      getReadVerses(driver, { userId: U, version: 'WEB', cycle: 1, bookOrder: 1, chapter: 1 }),
    ).toEqual([1]);
    expect(getCycleState(driver, U, 'WEB')).toEqual({ currentCycle: 2, completedCycles: 1 });
    expect(getCycleState(driver, U, 'KRV')).toEqual({ currentCycle: 1, completedCycles: 0 });
  });

  it('확정한 행은 다시 올려 보낸다 — 서버도 이 기록이 어느 역본인지 알아야 한다', () => {
    legacyDb();
    initSchema(driver);
    claimLegacyVersion(driver, 'WEB');

    const dirty = driver.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM reading_log WHERE dirty = 1',
    );
    expect(dirty[0]!.n).toBe(1);
  });

  it('확정 후 id가 새 자연 키 모양이 된다 — 같은 장을 다시 체크해도 행이 늘지 않는다', () => {
    legacyDb();
    initSchema(driver);
    claimLegacyVersion(driver, 'KRV');

    const ids = driver.all<{ id: string }>('SELECT id FROM reading_log');
    expect(ids[0]!.id).toBe('user-1:KRV:1:1:1');
  });

  it('확정할 기록이 없으면 0을 반환한다 (새 설치·두 번째 호출)', () => {
    initSchema(driver);
    expect(claimLegacyVersion(driver, 'KRV')).toBe(0);
    expect(claimLegacyVersion(driver, 'WEB')).toBe(0);
  });
});

describe('실제 크기의 기록으로 업그레이드하기', () => {
  /** 창세기 50장을 절까지 다 읽어 둔 구형 DB — 업데이트 전후로 진도가 같아야 한다 */
  function legacyGenesis(): { chapters: number; verses: number } {
    driver.exec(V1_SQL);
    const genesis = BIBLE_BOOKS.find((b) => b.order === 1)!;
    let verses = 0;
    for (let ch = 1; ch <= genesis.chapterCount; ch += 1) {
      driver.run(
        `INSERT INTO reading_log (id, user_id, cycle, book_order, chapter, read, read_at, source, updated_at, dirty)
         VALUES (?, 'user-1', 1, 1, ?, 1, '2026-06-20T08:00:00Z', 'manual', '2026-06-20T08:00:00Z', 0)`,
        [`user-1:1:1:${ch}`, ch],
      );
      for (let v = 1; v <= (genesis.verses[ch - 1] ?? 0); v += 1) {
        driver.run(
          `INSERT INTO verse_log (id, user_id, cycle, book_order, chapter, verse, read, read_at, updated_at, dirty)
           VALUES (?, 'user-1', 1, 1, ?, ?, 1, '2026-06-20T08:00:00Z', '2026-06-20T08:00:00Z', 0)`,
          [`user-1:1:1:${ch}:${v}`, ch, v],
        );
        verses += 1;
      }
    }
    return { chapters: genesis.chapterCount, verses };
  }

  it('읽은 장·절 수가 하나도 줄지 않는다', () => {
    const before = legacyGenesis();

    initSchema(driver);
    expect(claimLegacyVersion(driver, 'KRV')).toBe(before.chapters + before.verses);

    const scope = { userId: U, version: 'KRV', cycle: 1 } as const;
    expect(countReadInCycle(driver, scope)).toBe(before.chapters);
    const versesAfter = BIBLE_BOOKS[0]!.verses.reduce(
      (sum, _v, i) => sum + countVerseReads(driver, { ...scope, bookOrder: 1, chapter: i + 1 }),
      0,
    );
    expect(versesAfter).toBe(before.verses);
    // 진도도 그대로다 (창세기 50장)
    expect(progressSummary(getReadingEntries(driver, U, 'KRV'), 1).read).toBe(before.chapters);
    // 다른 역본은 아직 한 장도 읽지 않은 상태다
    expect(countReadInCycle(driver, { ...scope, version: 'WEB' })).toBe(0);
  });

  it('두 번 올려도(업데이트 후 재실행) 기록이 늘거나 줄지 않는다', () => {
    const before = legacyGenesis();
    initSchema(driver);
    claimLegacyVersion(driver, 'KRV');

    initSchema(driver);
    expect(claimLegacyVersion(driver, 'KRV')).toBe(0);

    expect(countReadInCycle(driver, { userId: U, version: 'KRV', cycle: 1 })).toBe(before.chapters);
    expect(driver.all('SELECT * FROM verse_log')).toHaveLength(before.verses);
  });
});

describe('이전 중간에 앱이 죽었을 때', () => {
  it('rename만 끝난 상태에서 다시 시작해도 기록을 되찾는다', () => {
    legacyDb();
    // 테이블 이름만 바꾼 채 끊긴 상태 — user_version도 아직 올라가지 않았다
    driver.exec('ALTER TABLE reading_log RENAME TO reading_log_v1');

    initSchema(driver);

    expect(schemaVersion(driver)).toBe(SCHEMA_VERSION);
    expect(driver.all('SELECT * FROM reading_log')).toHaveLength(1);
    expect(driver.all("SELECT name FROM sqlite_master WHERE name = 'reading_log_v1'")).toHaveLength(
      0,
    );
    expect(claimLegacyVersion(driver, 'KRV')).toBe(3);
    expect(getReadingEntries(driver, U, 'KRV')).toHaveLength(1);
  });

  it('복사까지 끝나고 끊긴 상태에서도 행이 늘지 않는다', () => {
    legacyDb();
    driver.exec('ALTER TABLE verse_log RENAME TO verse_log_v1');
    driver.exec(`
      CREATE TABLE verse_log (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, version TEXT NOT NULL DEFAULT 'KRV',
        cycle INTEGER NOT NULL DEFAULT 1, book_order INTEGER NOT NULL, chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 1, read_at TEXT,
        updated_at TEXT NOT NULL, dirty INTEGER NOT NULL DEFAULT 1,
        UNIQUE (user_id, version, cycle, book_order, chapter, verse)
      )`);
    driver.exec(`
      INSERT INTO verse_log (version, id, user_id, cycle, book_order, chapter, verse, read, read_at, updated_at, dirty)
      SELECT '', id, user_id, cycle, book_order, chapter, verse, read, read_at, updated_at, dirty FROM verse_log_v1`);

    initSchema(driver);

    expect(driver.all('SELECT * FROM verse_log')).toHaveLength(1);
    expect(driver.all("SELECT name FROM sqlite_master WHERE name = 'verse_log_v1'")).toHaveLength(
      0,
    );
  });
});

describe('이전 판정은 유일 키를 본다', () => {
  it('version 칸만 더해지고 제약은 옛 모양인 DB도 다시 세운다', () => {
    legacyDb();
    // 칸만 추가된 상태 — 유일 키는 아직 (user, cycle, book, chapter)다
    driver.exec("ALTER TABLE reading_log ADD COLUMN version TEXT NOT NULL DEFAULT ''");

    initSchema(driver);

    // 역본이 든 유일 키가 생겼으므로 같은 장을 두 역본에서 쓸 수 있다
    claimLegacyVersion(driver, 'KRV');
    setChapterRead(driver, {
      userId: U,
      version: 'WEB',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: true,
      now: 'T3',
    });
    expect(getReadingEntries(driver, U, 'KRV')).toHaveLength(1);
    expect(getReadingEntries(driver, U, 'WEB')).toHaveLength(1);
  });
});

describe('확정 중 충돌', () => {
  it('이미 그 역본에 같은 장이 있으면 기존 행을 남기고, 센 수에도 넣지 않는다', () => {
    legacyDb();
    initSchema(driver);
    // 업그레이드 후 사용자가 같은 장을 KRV로 다시 체크해 둔 상태
    setChapterRead(driver, {
      userId: U,
      version: 'KRV',
      cycle: 1,
      bookOrder: 1,
      chapter: 1,
      read: false,
      now: 'T3',
    });

    // 장 1건은 충돌로 버려지고, 절·회차 2건만 확정된다
    expect(claimLegacyVersion(driver, 'KRV')).toBe(2);

    const entries = getReadingEntries(driver, U, 'KRV');
    expect(entries).toHaveLength(1);
    expect(entries[0]!.read).toBe(false); // 업그레이드 후의 선택이 남는다
    expect(driver.all("SELECT * FROM reading_log WHERE version = ''")).toHaveLength(0);
  });
});

/**
 * 1.1.x 설치본의 메모 표 — 절이 없다(장마다 하나).
 * 절 메모(FR-65)를 들여올 때 적어 둔 글이 사라지지 않아야 한다.
 */
const V3_NOTE_SQL = `
CREATE TABLE chapter_note (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, book_order, chapter)
);
`;

interface NoteRowShape {
  id: string;
  verse: number;
  body: string;
  dirty: number;
}

function legacyNotes(): void {
  driver.exec(V3_NOTE_SQL);
  driver.run(
    `INSERT INTO chapter_note (id, user_id, book_order, chapter, body, updated_at, deleted, dirty)
     VALUES ('user-1:1:1', 'user-1', 1, 1, '태초에 하나님이', '2026-06-20T08:00:00Z', 0, 0)`,
  );
}

describe('메모에 절을 들여오는 이전 (v4)', () => {
  it('적어 둔 글을 장 전체 메모(verse 0)로 옮긴다', () => {
    legacyNotes();
    initSchema(driver);

    const rows = driver.all<NoteRowShape>('SELECT id, verse, body, dirty FROM chapter_note');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.verse).toBe(0);
    expect(rows[0]!.body).toBe('태초에 하나님이');
  });

  it('id를 절이 들어간 모양으로 다시 쓴다 — 같은 장의 절 메모와 부딪히지 않게', () => {
    legacyNotes();
    initSchema(driver);
    expect(driver.get<NoteRowShape>('SELECT id FROM chapter_note')!.id).toBe('user-1:1:1:0');
  });

  it('이미 맞춰 둔 행을 다시 올리게 만들지 않는다 (dirty 유지)', () => {
    legacyNotes();
    initSchema(driver);
    expect(driver.get<NoteRowShape>('SELECT dirty FROM chapter_note')!.dirty).toBe(0);
  });

  it('이전 중간에 끊겨도 다음 실행이 이어 간다', () => {
    legacyNotes();
    // 이름만 바꾼 채 끊긴 상태
    driver.exec('ALTER TABLE chapter_note RENAME TO chapter_note_v3');
    initSchema(driver);

    expect(driver.get<NoteRowShape>('SELECT body FROM chapter_note')!.body).toBe('태초에 하나님이');
    expect(driver.all('PRAGMA table_info(chapter_note_v3)')).toHaveLength(0);
  });

  it('새 설치는 건드릴 것이 없다', () => {
    initSchema(driver);
    initSchema(driver);
    expect(schemaVersion(driver)).toBe(SCHEMA_VERSION);
    expect(driver.all('SELECT * FROM chapter_note')).toHaveLength(0);
  });
});

/**
 * v5 설치본의 QT 표 — 네 칸(제목·요약·적용하기·기도하기)이 없다.
 *
 * CREATE TABLE IF NOT EXISTS는 이미 있는 표에 칸을 더해 주지 않는다. v5를 거쳐 간 기기가
 * 다섯 칸짜리 표를 그대로 들고 있으면 새 칸을 쓰는 질의가 전부 터진다.
 */
const V5_QT_SQL = `
CREATE TABLE qt_entry (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  qt_on TEXT NOT NULL,
  verse_ref TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  shared_group_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, qt_on)
);
`;

describe('v5 → v6 (QT에 네 칸)', () => {
  let legacy: SqliteDriver & { close(): void };

  beforeEach(() => {
    legacy = createNodeSqliteDriver();
    legacy.exec(V5_QT_SQL);
    legacy.exec('PRAGMA user_version = 5');
    legacy.run(
      `INSERT INTO qt_entry (id, user_id, qt_on, verse_ref, body, shared_group_id, updated_at, deleted, dirty)
       VALUES ('me:2026-12-17', 'me', '2026-12-17', '시편 23:1', '다섯 칸 시절에 쓴 묵상', '', 'T1', 0, 0)`,
    );
  });

  afterEach(() => legacy.close());

  it('칸을 더한다', () => {
    initSchema(legacy);
    const columns = legacy.all<{ name: string }>('PRAGMA table_info(qt_entry)').map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining(['title', 'summary', 'application', 'prayer']));
    // v5에서 한 번에 올라와도 v7의 칸까지 붙는다
    expect(columns).toContain('question');
    expect(schemaVersion(legacy)).toBe(SCHEMA_VERSION);
  });

  it('쓰여 있던 묵상이 그대로 남는다', () => {
    initSchema(legacy);
    const row = legacy.get<{ body: string; title: string; dirty: number }>(
      'SELECT body, title, dirty FROM qt_entry WHERE user_id = ?',
      ['me'],
    );
    // 새 칸은 빈 값, 이미 맞춰 둔 행은 다시 올리지 않는다(dirty=0 유지)
    expect(row).toEqual({ body: '다섯 칸 시절에 쓴 묵상', title: '', dirty: 0 });
  });

  it('두 번 돌려도 같다', () => {
    initSchema(legacy);
    expect(() => initSchema(legacy)).not.toThrow();
    expect(
      legacy
        .all('PRAGMA table_info(qt_entry)')
        .filter((c) => (c as { name: string }).name === 'title'),
    ).toHaveLength(1);
  });
});

const V6_QT_SQL = `
CREATE TABLE qt_entry (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  qt_on TEXT NOT NULL,
  verse_ref TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  application TEXT NOT NULL DEFAULT '',
  prayer TEXT NOT NULL DEFAULT '',
  shared_group_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, qt_on)
);
`;

describe('v6 → v7 (QT에 질문하기)', () => {
  let legacy: SqliteDriver & { close(): void };

  beforeEach(() => {
    legacy = createNodeSqliteDriver();
    legacy.exec(V6_QT_SQL);
    legacy.exec('PRAGMA user_version = 6');
    legacy.run(
      `INSERT INTO qt_entry (id, user_id, qt_on, verse_ref, title, body, shared_group_id, updated_at, deleted, dirty)
       VALUES ('me:2026-12-18', 'me', '2026-12-18', '시편 23:1', '나의 목자', '여섯 칸 시절에 쓴 묵상', '', 'T1', 0, 0)`,
    );
  });

  afterEach(() => legacy.close());

  it('질문 칸을 더한다', () => {
    initSchema(legacy);
    const columns = legacy.all<{ name: string }>('PRAGMA table_info(qt_entry)').map((c) => c.name);
    expect(columns).toContain('question');
    expect(schemaVersion(legacy)).toBe(SCHEMA_VERSION);
  });

  it('쓰여 있던 글이 그대로 남는다 — 질문만 비어 있다', () => {
    initSchema(legacy);
    const row = legacy.get<{ body: string; title: string; question: string; dirty: number }>(
      'SELECT body, title, question, dirty FROM qt_entry WHERE user_id = ?',
      ['me'],
    );
    // 이미 맞춰 둔 행은 칸이 늘었다고 다시 올리지 않는다(dirty=0 유지)
    expect(row).toEqual({
      body: '여섯 칸 시절에 쓴 묵상',
      title: '나의 목자',
      question: '',
      dirty: 0,
    });
  });

  it('두 번 돌려도 같다', () => {
    initSchema(legacy);
    expect(() => initSchema(legacy)).not.toThrow();
    expect(
      legacy
        .all('PRAGMA table_info(qt_entry)')
        .filter((c) => (c as { name: string }).name === 'question'),
    ).toHaveLength(1);
  });
});
