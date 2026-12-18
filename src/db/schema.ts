// 로컬 SQLite 스키마 (설계 §3.4). Postgres와 동일 논리 + 동기화 메타(dirty/queue/meta).
//
// 읽음 기록의 자연 키에는 역본(version)이 들어간다 — 개역한글을 읽은 것과 WEB을 읽은 것은
// 서로 다른 읽음이므로 한 장이 두 역본에서 각각의 행을 갖는다.

import { BibleVersion } from '../types/bible';
import { SqliteDriver, withTransaction } from './driver';

/** 올릴 때마다 migrate()에 그 단계를 더한다. PRAGMA user_version에 적힌다. */
export const SCHEMA_VERSION = 7;

/** 역본을 모르는 기록(1.0.x 이전 설치본)에 붙는 표시 — claimLegacyVersion이 걷어낸다 */
export const UNKNOWN_VERSION = '';

const READING_LOG_DDL = `
CREATE TABLE IF NOT EXISTS reading_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'KRV',
  cycle INTEGER NOT NULL DEFAULT 1,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 1,
  read_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, version, cycle, book_order, chapter)
);
`;

const VERSE_LOG_DDL = `
CREATE TABLE IF NOT EXISTS verse_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'KRV',
  cycle INTEGER NOT NULL DEFAULT 1,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 1,
  read_at TEXT,
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, version, cycle, book_order, chapter, verse)
);
`;

// 회차도 역본별이다 — 개역한글을 완독해 2회차로 올라가도 WEB은 1회차에 머물러야 한다.
/**
 * 메모가 붙는 자리에는 절이 들어간다 (FR-65).
 *
 * verse = 0은 **장 전체 메모**다(본문 위 메모 아이콘). 1 이상이면 그 절의 메모.
 * 따로 표를 만들지 않는 이유: 글·지우기·동기화 규칙이 완전히 같고, 목록 화면은 둘을
 * 한 줄기로 보여 줘야 한다.
 */
const CHAPTER_NOTE_DDL = `
CREATE TABLE IF NOT EXISTS chapter_note (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, book_order, chapter, verse)
);
`;

/**
 * QT 한 편 (FR-30).
 *
 * 여섯 칸으로 쓴다 - 말씀 구절 / 제목 / 요약 / 묵상(body) / 적용하기 / 기도하기.
 * body가 묵상인 까닭은 src/domain/qt.ts의 QtFields에 적어 두었다.
 *
 * 하루에 한 편이라 자연 키가 (user_id, qt_on) 하나다 - 메모·하이라이트와 똑같은 동기화
 * 규칙(LWW + dirty 보호)을 그대로 쓴다. 왜 하루 한 편인지는 src/domain/qt.ts에 적어 두었다.
 *
 * shared_group_id가 비어 있으면 혼자 쓴 글이다. 그룹에 나눈 뒤에야 그룹 id가 들어가는데,
 * 글 자체는 여기 남고 나눈 사본이 서버의 brt_post(kind='qt')로 간다 - 그룹을 나가거나
 * 그룹이 없어져도 내 글은 내게 남는다는 뜻이다.
 */
const QT_ENTRY_DDL = `
CREATE TABLE IF NOT EXISTS qt_entry (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  qt_on TEXT NOT NULL,
  verse_ref TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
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

const READING_CYCLE_DDL = `
CREATE TABLE IF NOT EXISTS reading_cycle (
  user_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'KRV',
  current_cycle INTEGER NOT NULL DEFAULT 1,
  completed_cycles INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, version)
);
`;

export const SCHEMA_SQL =
  READING_LOG_DDL +
  VERSE_LOG_DDL +
  READING_CYCLE_DDL +
  CHAPTER_NOTE_DDL +
  QT_ENTRY_DDL +
  `
CREATE INDEX IF NOT EXISTS idx_qt_entry_user
  ON qt_entry (user_id, qt_on DESC);
CREATE INDEX IF NOT EXISTS idx_reading_log_user_cycle
  ON reading_log (user_id, version, cycle);
CREATE INDEX IF NOT EXISTS idx_reading_log_dirty
  ON reading_log (dirty);
CREATE INDEX IF NOT EXISTS idx_verse_log_chapter
  ON verse_log (user_id, version, cycle, book_order, chapter);

-- 예약: 멱등 엔티티는 reading_log.dirty 플래그로 push한다(이 큐 미사용).
-- sync_queue는 향후 비멱등/순서의존 작업(미디어 업로드 등)용. (설계 §2.3 D-2)
CREATE TABLE IF NOT EXISTS sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  op TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_meta (
  entity TEXT PRIMARY KEY,
  last_synced_at TEXT
);

-- 메모와 하이라이트는 역본·회차를 키에 넣지 않는다 (도메인 근거: src/domain/note.ts).
-- 그 장을 두고 적은 생각과 그 구절에 그은 줄은 역본을 바꾸거나 2독을 시작해도 그대로다.
-- deleted: 읽음 기록의 read=0과 같은 soft-delete — 지운 사실도 동기화되어야 한다.
-- dirty: 아직 동기화 경로가 reading_log 하나뿐이므로(분석서 G-1) 지금은 쓰이지 않지만,
--        나중에 메모를 올릴 때 스키마를 또 바꾸지 않도록 미리 둔다.
CREATE TABLE IF NOT EXISTS verse_highlight (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  color TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, book_order, chapter, verse)
);

CREATE INDEX IF NOT EXISTS idx_chapter_note_user
  ON chapter_note (user_id, deleted, book_order, chapter, verse);
CREATE INDEX IF NOT EXISTS idx_verse_highlight_chapter
  ON verse_highlight (user_id, book_order, chapter, deleted);

-- 본문 캐시 (로컬 전용, 동기화 안 함). 번들 역본은 캐시를 쓰지 않고, 유료 역본(FR-50) 대비로 남겨 둔다.
CREATE TABLE IF NOT EXISTS verse_cache (
  version TEXT NOT NULL,
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (version, book_order, chapter, verse)
);
`;

/** 설치본의 스키마 버전. 1.0.x까지는 user_version을 쓰지 않았으므로 0으로 읽힌다. */
export function schemaVersion(driver: SqliteDriver): number {
  return driver.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
}

function columnsOf(driver: SqliteDriver, table: string): string[] {
  return driver.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
}

function tableExists(driver: SqliteDriver, table: string): boolean {
  return columnsOf(driver, table).length > 0;
}

/**
 * 역본이 들어간 유일 키(UNIQUE 또는 PRIMARY KEY)를 이미 갖고 있는가.
 *
 * "version 칸이 있는가"로 판정하면, 칸만 더해지고 제약은 옛 모양인 DB를 이전된 것으로 보게 된다.
 * 그 상태에서는 모든 쓰기가 `ON CONFLICT (user_id, version, ...)`에 맞는 인덱스를 찾지 못해 실패한다.
 */
function hasVersionedKey(driver: SqliteDriver, table: string): boolean {
  const indexes = driver.all<{ name: string; unique: number }>(`PRAGMA index_list(${table})`);
  return indexes.some(
    (idx) =>
      idx.unique === 1 &&
      driver
        .all<{ name: string }>(`PRAGMA index_info(${idx.name})`)
        .some((col) => col.name === 'version'),
  );
}

/**
 * 역본 칸을 자연 키에 넣는다. SQLite는 UNIQUE 제약을 뒤에 바꿀 수 없으므로
 * 테이블을 새로 만들고 옮겨 담는다. 기존 행의 역본은 아직 모르므로 UNKNOWN_VERSION으로 두고,
 * 설정을 읽을 수 있는 앱 시작 시점에 claimLegacyVersion이 확정한다.
 *
 * 중간에 앱이 죽어도 다시 이어 간다. 한 테이블씩 rename → create → copy → drop을 지나는데
 * 어느 단계에서 끊겨도 다음 실행이 같은 자리에서 다시 시작하도록, 남아 있는 `_v1`을 먼저 찾는다
 * (rename만 끝난 상태를 "옮길 것이 없다"로 읽으면 기록이 `_v1`에 갇힌 채 빈 표가 보인다).
 * 복사는 id를 그대로 가져가는 INSERT OR IGNORE이므로 두 번 돌아도 행이 늘지 않는다.
 */
function migrateToV2(driver: SqliteDriver): void {
  const moves: Array<{ table: string; ddl: string; columns: string[] }> = [
    {
      table: 'reading_log',
      ddl: READING_LOG_DDL,
      columns: [
        'id',
        'user_id',
        'cycle',
        'book_order',
        'chapter',
        'read',
        'read_at',
        'source',
        'updated_at',
        'dirty',
      ],
    },
    {
      table: 'verse_log',
      ddl: VERSE_LOG_DDL,
      columns: [
        'id',
        'user_id',
        'cycle',
        'book_order',
        'chapter',
        'verse',
        'read',
        'read_at',
        'updated_at',
        'dirty',
      ],
    },
    {
      table: 'reading_cycle',
      ddl: READING_CYCLE_DDL,
      columns: ['user_id', 'current_cycle', 'completed_cycles', 'updated_at', 'dirty'],
    },
  ];

  for (const { table, ddl, columns } of moves) {
    const old = `${table}_v1`;
    const leftover = tableExists(driver, old); // 지난번에 중간에 끊긴 이전
    if (!leftover && (!tableExists(driver, table) || hasVersionedKey(driver, table))) continue;
    const list = columns.join(', ');
    if (!leftover) driver.exec(`ALTER TABLE ${table} RENAME TO ${old}`);
    driver.exec(ddl);
    // dirty는 그대로 옮긴다 — 이미 서버와 맞춰 둔 행을 다시 올리게 만들지 않는다
    driver.exec(
      `INSERT OR IGNORE INTO ${table} (version, ${list}) SELECT '${UNKNOWN_VERSION}', ${list} FROM ${old}`,
    );
    driver.exec(`DROP TABLE ${old}`);
  }
}

/**
 * 메모의 자연 키에 절을 넣는다. UNIQUE는 뒤에 바꿀 수 없으므로 표를 새로 만들고 옮겨 담는다
 * (migrateToV2와 같은 방식 — 중간에 끊겨도 남아 있는 `_v3`를 먼저 찾아 이어 간다).
 *
 * 옛 메모는 모두 장 전체 메모이므로 verse = 0으로 간다. id도 절이 들어간 모양으로 다시 쓴다 —
 * 옛 id를 그대로 두면 같은 장의 절 메모와 id가 부딪힌다.
 */
function migrateToV4(driver: SqliteDriver): void {
  const table = 'chapter_note';
  const old = `${table}_v3`;
  const leftover = tableExists(driver, old);
  if (!leftover && (!tableExists(driver, table) || columnsOf(driver, table).includes('verse')))
    return;
  if (!leftover) driver.exec(`ALTER TABLE ${table} RENAME TO ${old}`);
  driver.exec(CHAPTER_NOTE_DDL);
  // dirty는 그대로 옮긴다 — 이미 서버와 맞춰 둔 행을 다시 올리게 만들지 않는다
  driver.exec(
    `INSERT OR IGNORE INTO ${table}
       (id, user_id, book_order, chapter, verse, body, updated_at, deleted, dirty)
     SELECT user_id || ':' || book_order || ':' || chapter || ':0',
            user_id, book_order, chapter, 0, body, updated_at, deleted, dirty
     FROM ${old}`,
  );
  driver.exec(`DROP TABLE ${old}`);
}

/**
 * QT에 네 칸을 더한다 — 제목·요약·적용하기·기도하기 (2026-12-17).
 *
 * 표를 다시 만들지 않고 ALTER로 더한다: CREATE TABLE IF NOT EXISTS는 **이미 있는 표에
 * 칸을 더해 주지 않는다**. v5를 거쳐 간 기기(이 세션에서 쓴 개발 기기)는 다섯 칸짜리
 * qt_entry를 들고 있고, 그대로 두면 새 칸을 쓰는 질의가 전부 터진다.
 *
 * 이미 칸이 있으면 아무것도 하지 않는다 — 여러 번 돌려도 같다.
 */
function migrateToV6(driver: SqliteDriver): void {
  if (!tableExists(driver, 'qt_entry')) return; // 아래 SCHEMA_SQL이 일곱 칸으로 만든다
  const have = columnsOf(driver, 'qt_entry');
  for (const column of ['title', 'summary', 'application', 'prayer']) {
    if (!have.includes(column)) {
      driver.exec(`ALTER TABLE qt_entry ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
    }
  }
}

/** v7: QT에 질문하기 한 칸. v6과 같은 모양이다 — CREATE TABLE IF NOT EXISTS는 칸을 더하지 않는다 */
function migrateToV7(driver: SqliteDriver): void {
  if (!tableExists(driver, 'qt_entry')) return;
  if (columnsOf(driver, 'qt_entry').includes('question')) return;
  driver.exec(`ALTER TABLE qt_entry ADD COLUMN question TEXT NOT NULL DEFAULT ''`);
}

export function initSchema(driver: SqliteDriver): void {
  // 이전은 한 트랜잭션으로 — 중간에 실패하면 옛 모양 그대로 되돌아간다.
  // (단계별 이어가기도 그대로 둔다: 프로세스가 통째로 죽으면 트랜잭션조차 남지 않는다.)
  // v2: 역본을 자연 키에 넣는 이전(옮길 데이터가 있다).
  // v3: 메모·하이라이트 표 추가 — 새 표뿐이라 CREATE TABLE IF NOT EXISTS로 끝난다.
  // v4: 메모 키에 절을 넣는 이전(옮길 데이터가 있다).
  // v5: QT 표 추가 — 새 표뿐이라 CREATE TABLE IF NOT EXISTS로 끝난다(v3과 같다).
  // v6: QT에 네 칸 추가 — 이미 있는 표에는 ALTER가 필요하다(옮길 데이터는 없다).
  // v7: QT에 질문하기 한 칸 — v6과 같다.
  if (schemaVersion(driver) < 2) withTransaction(driver, () => migrateToV2(driver));
  if (schemaVersion(driver) < 4) withTransaction(driver, () => migrateToV4(driver));
  if (schemaVersion(driver) < 6) withTransaction(driver, () => migrateToV6(driver));
  if (schemaVersion(driver) < 7) withTransaction(driver, () => migrateToV7(driver));
  driver.exec(SCHEMA_SQL);
  driver.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/** 자연 키 모양을 SQL로 다시 쓰는 식 — 역본이 키에 들어오면서 id도 바뀐다 */
function idExpression(columns: string[]): string {
  return columns.map((c) => (c === 'version' ? '?' : c)).join(` || ':' || `);
}

/**
 * 역본을 모르는 기존 기록을 한 역본 것으로 확정한다. 확정한 행 수를 반환한다.
 *
 * 1.0.x까지 읽음 기록에는 역본이 없었다. 그 기록은 사용자가 그때 보고 있던 역본으로 읽은 것이므로
 * 설정에 저장된 역본에 귀속시킨다 — 그러면 업데이트 직후에도 화면의 진도가 그대로 보인다.
 * 이미 같은 키의 행이 있으면(두 번 호출 등) 기존 행을 남기고 미정 행을 버린다.
 *
 * 확정한 행은 dirty=1로 둔다 — 자연 키가 바뀌었으므로 서버도 이 행이 어느 역본인지 알아야 한다.
 */
export function claimLegacyVersion(driver: SqliteDriver, version: BibleVersion): number {
  const tables: Array<{ table: string; idColumns: string[] | null }> = [
    { table: 'reading_log', idColumns: ['user_id', 'version', 'cycle', 'book_order', 'chapter'] },
    {
      table: 'verse_log',
      idColumns: ['user_id', 'version', 'cycle', 'book_order', 'chapter', 'verse'],
    },
    { table: 'reading_cycle', idColumns: null },
  ];
  const pendingIn = (table: string): number =>
    driver.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE version = ?`, [
      UNKNOWN_VERSION,
    ])?.n ?? 0;

  let claimed = 0;
  for (const { table, idColumns } of tables) {
    const before = pendingIn(table);
    if (before === 0) continue; // 확정할 것이 없으면 쓰기까지 가지 않는다 (앱 시작마다 호출된다)
    const idSet = idColumns ? `, id = ${idExpression(idColumns)}` : '';
    driver.run(
      `UPDATE OR IGNORE ${table} SET version = ?${idSet}, dirty = 1 WHERE version = ?`,
      idColumns ? [version, version, UNKNOWN_VERSION] : [version, UNKNOWN_VERSION],
    );
    // 이미 그 역본에 같은 키의 행이 있어 옮기지 못한 미정 행은 버린다 (기존 행이 더 정확하다)
    const stranded = pendingIn(table);
    driver.run(`DELETE FROM ${table} WHERE version = ?`, [UNKNOWN_VERSION]);
    claimed += before - stranded;
  }
  return claimed;
}
