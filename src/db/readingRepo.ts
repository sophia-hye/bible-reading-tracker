// 읽기 기록 저장소 (Infrastructure). 드라이버에 SQL을 위임.
// 멱등 업서트 / soft-delete / dirty 동기화 / last-write-wins 머지(설계 §2.3).
//
// 모든 읽음 기록은 역본(version)별이다 — 개역한글로 읽은 장은 WEB에서는 아직 안 읽은 장이다.
// 그래서 역본이 자연 키의 일부이고, 조회도 반드시 역본을 받는다.

import { BibleVersion, isBibleVersion, ReadingLogEntry } from '../types/bible';
import { SqliteDriver, SqlValue, withTransaction } from './driver';
import { DirtyRow, MergeResult, SyncedRow } from './syncTypes';

// 동기화 공통 타입은 메모 저장소도 쓴다(syncTypes). 여기서 다시 내보내 기존 호출부를 그대로 둔다.
export type { DirtyRow, MergeResult, SyncedRow } from './syncTypes';

/** 한 역본의 한 회차 */
export interface CycleRef {
  userId: string;
  version: BibleVersion;
  cycle: number;
}

/** 한 역본의 한 장 — 읽음 기록이 가리키는 가장 작은 좌표 */
export interface ChapterRef extends CycleRef {
  bookOrder: number;
  chapter: number;
}

export interface SetChapterInput extends ChapterRef {
  read: boolean;
  /** ISO timestamp */
  now: string;
  source?: string;
}

interface ReadingLogRow {
  id: string;
  user_id: string;
  version: string;
  cycle: number;
  book_order: number;
  chapter: number;
  read: number;
  read_at: string | null;
  source: string;
  updated_at: string;
  dirty: number;
}

/** 자연 키 = 멱등 단위 (user, version, cycle, book, chapter) */
export function naturalKey(
  userId: string,
  version: BibleVersion,
  cycle: number,
  bookOrder: number,
  chapter: number,
): string {
  return `${userId}:${version}:${cycle}:${bookOrder}:${chapter}`;
}

const UPSERT_SQL = `
INSERT INTO reading_log (id, user_id, version, cycle, book_order, chapter, read, read_at, source, updated_at, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
ON CONFLICT (user_id, version, cycle, book_order, chapter) DO UPDATE SET
  read = excluded.read,
  read_at = excluded.read_at,
  source = excluded.source,
  updated_at = excluded.updated_at,
  dirty = 1
`;

/**
 * 장 읽음/해제 설정 (멱등). 체크=read_at 기록, 해제=soft-delete(read=0, read_at=null).
 * 같은 장을 여러 번 호출해도 reading_log에는 역본마다 1행만 유지된다.
 */
export function setChapterRead(driver: SqliteDriver, input: SetChapterInput): void {
  const { userId, version, cycle, bookOrder, chapter, read, now, source = 'manual' } = input;
  const readAt = read ? now : null;
  driver.run(UPSERT_SQL, [
    naturalKey(userId, version, cycle, bookOrder, chapter),
    userId,
    version,
    cycle,
    bookOrder,
    chapter,
    read ? 1 : 0,
    readAt,
    source,
    now,
  ]);
}

function rowToEntry(r: ReadingLogRow): ReadingLogEntry {
  return { bookOrder: r.book_order, chapter: r.chapter, cycle: r.cycle, read: r.read === 1 };
}

/** 한 역본의 전체 읽기 기록 (도메인 입력용) */
export function getReadingEntries(
  driver: SqliteDriver,
  userId: string,
  version: BibleVersion,
): ReadingLogEntry[] {
  return driver
    .all<ReadingLogRow>('SELECT * FROM reading_log WHERE user_id = ? AND version = ?', [
      userId,
      version,
    ])
    .map(rowToEntry);
}

/**
 * 읽은 날짜(YYYY-MM-DD) 목록 — streak/주간 계산용. read_at 기준, 회차·역본 무관.
 * 어떤 역본을 읽었든 그날 성경을 읽은 것이므로 연속 기록은 역본을 가리지 않는다.
 */
/**
 * 이 기기에 **다른 계정의** 읽은 기록이 남아 있는지.
 *
 * 로그아웃하면 화면이 게스트 영역으로 바뀌어 트래커가 텅 빈다. 기록은 그 계정 아래 그대로
 * 있지만 빈 격자는 아무 말도 하지 않아, 사람은 기록을 잃은 것으로 본다. 이 값이 참이면
 * 화면이 "다시 로그인하면 돌아온다"고 말해 줄 수 있다.
 */
export function hasOtherUserReading(driver: SqliteDriver, userId: string): boolean {
  const rows = driver.all<{ one: number }>(
    'SELECT 1 AS one FROM reading_log WHERE user_id != ? AND read = 1 LIMIT 1',
    [userId],
  );
  return rows.length > 0;
}

export function getReadDates(driver: SqliteDriver, userId: string): string[] {
  return driver
    .all<{
      d: string;
    }>(
      'SELECT DISTINCT substr(read_at, 1, 10) AS d FROM reading_log WHERE user_id = ? AND read = 1 AND read_at IS NOT NULL ORDER BY d',
      [userId],
    )
    .map((r) => r.d);
}

/**
 * 읽은 날마다 그날 지나간 장 수 (배지용). 역본·회차를 가리지 않는다 —
 * 무엇으로 읽었든 그날 읽은 것이고, 받은 배지는 사라지지 않는다.
 *
 * 같은 장을 다른 역본으로 또 읽으면 그날 수가 둘로 센다. 하루에 몇 장을 지나갔는지를
 * 묻는 배지이므로 그것이 맞다.
 */
export function getReadDayCounts(
  driver: SqliteDriver,
  userId: string,
): Array<{ date: string; chapters: number }> {
  return driver
    .all<{ d: string; n: number }>(
      `SELECT substr(read_at, 1, 10) AS d, COUNT(*) AS n FROM reading_log
       WHERE user_id = ? AND read = 1 AND read_at IS NOT NULL
       GROUP BY d ORDER BY d`,
      [userId],
    )
    .map((r) => ({ date: r.d, chapters: r.n }));
}

/** 한 역본의 특정 회차에서 읽은 장 수 */
export function countReadInCycle(driver: SqliteDriver, ref: CycleRef): number {
  const row = driver.get<{ n: number }>(
    'SELECT COUNT(*) AS n FROM reading_log WHERE user_id = ? AND version = ? AND cycle = ? AND read = 1',
    [ref.userId, ref.version, ref.cycle],
  );
  return row?.n ?? 0;
}

/**
 * 역본이 확정된 미동기화 행만. 역본을 가리지 않되(동기화는 모든 역본을 올린다),
 * 아직 확정되지 않은 기록(version = UNKNOWN_VERSION)은 올리지 않는다 — 서버에 "역본 없는 읽음"이
 * 남으면 나중에 어느 역본으로도 되돌릴 수 없다.
 */
const DIRTY_WHERE = `WHERE user_id = ? AND dirty = 1 AND version <> ''`;

/** 미동기화(dirty) 읽기 기록 */
export function getDirtyReadingLogs(driver: SqliteDriver, userId: string): ReadingLogEntry[] {
  return driver
    .all<ReadingLogRow>(`SELECT * FROM reading_log ${DIRTY_WHERE}`, [userId])
    .map(rowToEntry);
}

/** 미동기화 읽기 기록을 push 페이로드(서버 행 형태 + 로컬 id)로 조회 */
export function getDirtyReadingRows(
  driver: SqliteDriver,
  userId: string,
): Array<DirtyRow<RemoteReadingLog>> {
  return driver
    .all<ReadingLogRow>(`SELECT * FROM reading_log ${DIRTY_WHERE}`, [userId])
    .filter((r): r is ReadingLogRow & { version: BibleVersion } => isBibleVersion(r.version))
    .map((r) => ({
      id: r.id,
      row: {
        userId: r.user_id,
        version: r.version,
        cycle: r.cycle,
        bookOrder: r.book_order,
        chapter: r.chapter,
        read: r.read === 1,
        readAt: r.read_at,
        updatedAt: r.updated_at,
        source: r.source,
      },
    }));
}

/**
 * 동기화 완료 표시.
 *
 * `updated_at`이 보낸 때와 같은 행만 지운다. push가 네트워크를 기다리는 동안 사용자가
 * 그 장을 다시 체크·해제하면 같은 id에 더 새 판이 덮여 있는데, id만 보고 dirty를 지우면
 * 그 변경이 영원히 서버에 안 올라가고(로컬은 안읽음, 서버는 읽음) 다른 기기에 계속 읽음으로 보인다.
 */
export function markReadingLogsSynced(driver: SqliteDriver, rows: readonly SyncedRow[]): void {
  for (const row of rows) {
    driver.run('UPDATE reading_log SET dirty = 0 WHERE id = ? AND updated_at = ?', [
      row.id,
      row.updatedAt,
    ]);
  }
}

// ---- 절(verse) 단위 기록 (verse_log) ----

export interface SetVerseInput extends ChapterRef {
  verse: number;
  read: boolean;
  now: string;
}

export function verseKey(
  userId: string,
  version: BibleVersion,
  cycle: number,
  bookOrder: number,
  chapter: number,
  verse: number,
): string {
  return `${userId}:${version}:${cycle}:${bookOrder}:${chapter}:${verse}`;
}

const VERSE_INSERT_HEAD = `
INSERT INTO verse_log (id, user_id, version, cycle, book_order, chapter, verse, read, read_at, updated_at, dirty)
VALUES `;
const VERSE_ROW = '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)';
const VERSE_CONFLICT = `
ON CONFLICT (user_id, version, cycle, book_order, chapter, verse) DO UPDATE SET
  read = excluded.read,
  read_at = excluded.read_at,
  updated_at = excluded.updated_at,
  dirty = 1
`;
const VERSE_UPSERT_SQL = VERSE_INSERT_HEAD + VERSE_ROW + VERSE_CONFLICT;

/**
 * 한 문장에 담는 절 수. 행마다 바인딩 10개를 쓰므로 90행이면 900개 —
 * 바인딩 한도를 999로 잡는 오래된 SQLite 빌드에도 들어간다(최신 빌드는 32766).
 */
const VERSE_ROWS_PER_STATEMENT = 90;

function verseParams(input: Omit<SetVerseInput, 'verse'>, verse: number): SqlValue[] {
  const { userId, version, cycle, bookOrder, chapter, read, now } = input;
  return [
    verseKey(userId, version, cycle, bookOrder, chapter, verse),
    userId,
    version,
    cycle,
    bookOrder,
    chapter,
    verse,
    read ? 1 : 0,
    read ? now : null,
    now,
  ];
}

/** 절 읽음/해제 (멱등, soft-delete) */
export function setVerseRead(driver: SqliteDriver, input: SetVerseInput): void {
  const { verse, ...rest } = input;
  driver.run(VERSE_UPSERT_SQL, verseParams(rest, verse));
}

/**
 * 여러 절을 한 문장으로 — 장 단위 체크는 절 행을 최대 176개(시편 119편) 쓴다.
 * 한 절씩 돌면 드래그 중 점마다 수백 번의 왕복이 쌓여 제스처가 끊긴다.
 * 절 번호는 중복이 없어야 한다(한 문장 안에서 같은 행을 두 번 UPSERT할 수 없다).
 */
export function setVersesRead(
  driver: SqliteDriver,
  input: Omit<SetVerseInput, 'verse'>,
  verses: number[],
): void {
  for (let start = 0; start < verses.length; start += VERSE_ROWS_PER_STATEMENT) {
    const chunk = verses.slice(start, start + VERSE_ROWS_PER_STATEMENT);
    const sql = VERSE_INSERT_HEAD + chunk.map(() => VERSE_ROW).join(', ') + VERSE_CONFLICT;
    driver.run(
      sql,
      chunk.flatMap((verse) => verseParams(input, verse)),
    );
  }
}

export interface SetChapterUnitInput extends ChapterRef {
  /** 이 장의 기준 절 수 (verse-counts) */
  verseCount: number;
  read: boolean;
  now: string;
}

/**
 * 장 단위로 읽음을 기록한다 — 장 행과 그 장의 절 행을 함께 맞춘다.
 *
 * "장 읽음 = 그 장의 절을 모두 읽음"이 앱의 불변식이고 reconcileChapters가 이를 강제하므로,
 * 장만 체크하고 절을 비워 두면 다음 실행에서 체크가 지워진다. 그래서 절 행까지 쓴다.
 * 해제할 때는 기준 절 수를 넘는 절 번호(역본에 따라 더 많을 수 있다)도 함께 지운다.
 */
export function setChapterUnitRead(driver: SqliteDriver, input: SetChapterUnitInput): void {
  const { userId, version, cycle, bookOrder, chapter, verseCount, read, now } = input;
  withTransaction(driver, () => {
    setChapterRead(driver, { userId, version, cycle, bookOrder, chapter, read, now });
    if (read) {
      setVersesRead(
        driver,
        { userId, version, cycle, bookOrder, chapter, read: true, now },
        Array.from({ length: verseCount }, (_v, i) => i + 1),
      );
    } else {
      // 기준을 넘는 절 번호까지 한 번에. verse_log는 soft-delete + dirty 전제이므로
      // 행을 지우지 않고 read=0으로 둔다. (verse_log는 아직 동기화 대상이 아니다 —
      // 동기화에 올릴 때 해제가 전파되도록 dirty를 미리 세워 둔다.)
      driver.run(
        `UPDATE verse_log SET read = 0, read_at = NULL, updated_at = ?, dirty = 1
         WHERE user_id = ? AND version = ? AND cycle = ? AND book_order = ? AND chapter = ? AND read = 1`,
        [now, userId, version, cycle, bookOrder, chapter],
      );
    }
  });
}

/** 한 장에서 읽은 절 번호 목록 (그 역본, 그 회차) */
export function getReadVerses(driver: SqliteDriver, ref: ChapterRef): number[] {
  return driver
    .all<{ verse: number }>(
      `SELECT verse FROM verse_log
       WHERE user_id = ? AND version = ? AND cycle = ? AND book_order = ? AND chapter = ? AND read = 1
       ORDER BY verse`,
      [ref.userId, ref.version, ref.cycle, ref.bookOrder, ref.chapter],
    )
    .map((r) => r.verse);
}

/** 한 장에서 읽은 절 수 (그 역본, 그 회차) */
export function countVerseReads(driver: SqliteDriver, ref: ChapterRef): number {
  const row = driver.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM verse_log
     WHERE user_id = ? AND version = ? AND cycle = ? AND book_order = ? AND chapter = ? AND read = 1`,
    [ref.userId, ref.version, ref.cycle, ref.bookOrder, ref.chapter],
  );
  return row?.n ?? 0;
}

// ---- 회차 상태 (reading_cycle) ----
// 회차도 역본별이다 — 한 역본을 완독해 회차가 올라가도 다른 역본은 제 회차에 머문다.

export interface CycleState {
  currentCycle: number;
  completedCycles: number;
}

export function getCycleState(
  driver: SqliteDriver,
  userId: string,
  version: BibleVersion,
): CycleState {
  const row = driver.get<{ current_cycle: number; completed_cycles: number }>(
    'SELECT current_cycle, completed_cycles FROM reading_cycle WHERE user_id = ? AND version = ?',
    [userId, version],
  );
  return row
    ? { currentCycle: row.current_cycle, completedCycles: row.completed_cycles }
    : { currentCycle: 1, completedCycles: 0 };
}

export function upsertCycleState(
  driver: SqliteDriver,
  userId: string,
  version: BibleVersion,
  state: CycleState,
  now: string,
): void {
  driver.run(
    `INSERT INTO reading_cycle (user_id, version, current_cycle, completed_cycles, updated_at, dirty)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT (user_id, version) DO UPDATE SET
       current_cycle = excluded.current_cycle,
       completed_cycles = excluded.completed_cycles,
       updated_at = excluded.updated_at,
       dirty = 1`,
    [userId, version, state.currentCycle, state.completedCycles, now],
  );
}

// ---- 본문 캐시 (verse_cache) ----
// 번들 역본은 캐시를 쓰지 않는다. 테이블과 정리 함수는 낡은 캐시 청소와
// 유료 역본(FR-50, 서버 전달분) 대비로 남겨 둔다.

/** 본문 캐시 전체 삭제 (정리 로직 변경 등으로 무효화 시) */
export function clearVerseCache(driver: SqliteDriver): void {
  driver.run('DELETE FROM verse_cache');
}

// ---- 게스트 → 계정 데이터 이관 ----

/**
 * 이관할 표와, 그 표의 id를 새 소유자 기준으로 다시 만드는 SQL 식.
 *
 * **표를 빠뜨리면 그 표의 데이터는 로그인 직후 사라져 보인다** — 행은 남지만 'local'
 * 소유라 새 계정으로는 꺼낼 길이 없다. 메모·하이라이트가 그래서 여기 들어 있다.
 *
 * id를 다시 만드는 이유: id에 소유자가 들어 있어(naturalKey·chapterNoteKey 등) 소유자만
 * 바꾸면 id에 옛 소유자가 남는다. 그 자체는 조용하지만, 게스트가 로그인했다가 로그아웃한 뒤
 * 같은 장을 다시 건드리면 새로 만든 id('local:...')가 이관된 행의 id와 부딪혀 INSERT가
 * PRIMARY KEY 위반으로 터진다 — 업서트의 ON CONFLICT 절은 자연 키를 보므로 이 충돌을
 * 받아 주지 않는다.
 *
 * 식은 각 표의 키 함수와 글자 그대로 같은 값을 내야 한다. reassign.test.ts가 그걸 붙들고 있다.
 */
const REASSIGN_TABLES: ReadonlyArray<{ table: string; idExpr: string | null }> = [
  {
    table: 'reading_log',
    idExpr: `? || ':' || version || ':' || cycle || ':' || book_order || ':' || chapter`,
  },
  {
    table: 'verse_log',
    idExpr: `? || ':' || version || ':' || cycle || ':' || book_order || ':' || chapter || ':' || verse`,
  },
  // id 열이 없다 (PRIMARY KEY = user_id, version)
  { table: 'reading_cycle', idExpr: null },
  // 메모 id에는 절이 들어간다 (FR-65) — 빠뜨리면 같은 장의 절 메모끼리 id가 부딪힌다
  { table: 'chapter_note', idExpr: `? || ':' || book_order || ':' || chapter || ':' || verse` },
  {
    table: 'verse_highlight',
    idExpr: `? || ':' || book_order || ':' || chapter || ':' || verse`,
  },
  // QT 키는 날짜 하나다 (src/db/qtRepo.ts qtEntryKey) — 게스트가 쓴 QT도 로그인하면 따라온다
  { table: 'qt_entry', idExpr: `? || ':' || qt_on` },
];

/**
 * fromUser(예: 'local')의 기록을 toUser(로그인 uid)로 이관.
 * 충돌(이미 toUser에 같은 키 존재) 시 toUser 것을 유지(UPDATE OR IGNORE), 남은 fromUser 행은 삭제.
 * 이관된 행은 dirty=1로 표시되어 다음 동기화에 업로드된다.
 */
export function reassignUser(driver: SqliteDriver, fromUser: string, toUser: string): void {
  for (const { table, idExpr } of REASSIGN_TABLES) {
    const assign = idExpr === null ? 'user_id = ?' : `user_id = ?, id = ${idExpr}`;
    const params = idExpr === null ? [toUser, fromUser] : [toUser, toUser, fromUser];
    driver.run(`UPDATE OR IGNORE ${table} SET ${assign}, dirty = 1 WHERE user_id = ?`, params);
    driver.run(`DELETE FROM ${table} WHERE user_id = ?`, [fromUser]);
  }
}

// ---- 동기화 메타 ----

export function getLastSynced(driver: SqliteDriver, entity: string): string | null {
  const row = driver.get<{ last_synced_at: string | null }>(
    'SELECT last_synced_at FROM sync_meta WHERE entity = ?',
    [entity],
  );
  return row?.last_synced_at ?? null;
}

export function setLastSynced(driver: SqliteDriver, entity: string, iso: string): void {
  driver.run(
    `INSERT INTO sync_meta (entity, last_synced_at) VALUES (?, ?)
     ON CONFLICT (entity) DO UPDATE SET last_synced_at = excluded.last_synced_at`,
    [entity, iso],
  );
}

// ---- Pull 머지 (last-write-wins + dirty 보호 + 타이브레이커, 설계 §2.3) ----

export interface RemoteReadingLog {
  userId: string;
  version: BibleVersion;
  cycle: number;
  bookOrder: number;
  chapter: number;
  read: boolean;
  readAt: string | null;
  updatedAt: string;
  source?: string;
}

/**
 * 서버 행을 로컬에 머지.
 * - 로컬 없음 → 삽입(dirty=0)
 * - 로컬 dirty=1 → 보호(스킵): 로컬 미전송 변경을 먼저 push해야 함
 * - 로컬 dirty=0 → updated_at이 더 최신이면 적용. 동률이면 read=true 우선(H-1 타이브레이커)
 */
export function mergeRemoteReadingLog(driver: SqliteDriver, remote: RemoteReadingLog): MergeResult {
  const local = driver.get<ReadingLogRow>(
    'SELECT * FROM reading_log WHERE user_id = ? AND version = ? AND cycle = ? AND book_order = ? AND chapter = ?',
    [remote.userId, remote.version, remote.cycle, remote.bookOrder, remote.chapter],
  );

  const apply = (): void => {
    driver.run(
      `INSERT INTO reading_log (id, user_id, version, cycle, book_order, chapter, read, read_at, source, updated_at, dirty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT (user_id, version, cycle, book_order, chapter) DO UPDATE SET
         read = excluded.read, read_at = excluded.read_at, source = excluded.source,
         updated_at = excluded.updated_at, dirty = 0`,
      [
        naturalKey(remote.userId, remote.version, remote.cycle, remote.bookOrder, remote.chapter),
        remote.userId,
        remote.version,
        remote.cycle,
        remote.bookOrder,
        remote.chapter,
        remote.read ? 1 : 0,
        remote.readAt,
        remote.source ?? 'manual',
        remote.updatedAt,
      ],
    );
  };

  if (!local) {
    apply();
    return 'inserted';
  }
  if (local.dirty === 1) return 'skipped'; // 로컬 미전송 변경 보호

  if (remote.updatedAt > local.updated_at) {
    apply();
    return 'updated';
  }
  if (remote.updatedAt === local.updated_at) {
    // 타이브레이커: read=true 우선
    const remoteRead = remote.read ? 1 : 0;
    if (remoteRead === 1 && local.read === 0) {
      apply();
      return 'updated';
    }
  }
  return 'skipped';
}

/**
 * 한 해에 읽은 장들 — 연말 리포트용 (프리미엄).
 *
 * 역본을 가리지 않고, 읽은 날짜(read_at)가 그 해인 행만 돌려준다. 해제한 행(read=0)은
 * 읽지 않은 것이므로 빠진다. 날짜 비교는 문자열 접두사로 한다 — read_at은 ISO라서
 * 사전식 비교가 시간순 비교와 같고, 인덱스 없이도 한 해 분량(최대 수천 행)은 가볍다.
 */
export function getReadEventsInYear(
  driver: SqliteDriver,
  userId: string,
  year: number,
): Array<{ date: string; version: string; bookOrder: number; chapter: number }> {
  return driver
    .all<{ date: string; version: string; book_order: number; chapter: number }>(
      `SELECT substr(read_at, 1, 10) AS date, version, book_order, chapter
       FROM reading_log
       WHERE user_id = ? AND read = 1 AND read_at IS NOT NULL AND substr(read_at, 1, 4) = ?
       ORDER BY read_at`,
      [userId, String(year)],
    )
    .map((r) => ({
      date: r.date,
      version: r.version,
      bookOrder: r.book_order,
      chapter: r.chapter,
    }));
}

/**
 * 한 달에 읽은 장·절 — 달력 탭용 (FR-60).
 *
 * 장 행과 절 행을 함께 돌려준다. 장 단위로 체크하면 절 행까지 함께 쓰이므로(setChapterUnitRead)
 * 절 목록이 더 자세한 쪽이고, 절 단위로만 체크한 반쪽 장은 장 행이 없다. 어느 쪽을 보여 줄지는
 * 사용자의 체크 단위가 정한다 — 그 판단은 화면이 한다.
 *
 * 역본을 가리지 않는다. 무엇으로 읽었든 그날 성경을 읽은 것이다.
 * 날짜 비교는 문자열 접두사로 한다 — read_at은 ISO라 사전식 비교가 시간순과 같다.
 */
export function getMonthReadEvents(
  driver: SqliteDriver,
  userId: string,
  month: string,
): {
  chapters: Array<{ date: string; bookOrder: number; chapter: number }>;
  verses: Array<{ date: string; bookOrder: number; chapter: number; verse: number }>;
} {
  const chapters = driver
    .all<{ date: string; book_order: number; chapter: number }>(
      `SELECT substr(read_at, 1, 10) AS date, book_order, chapter
       FROM reading_log
       WHERE user_id = ? AND read = 1 AND read_at IS NOT NULL AND substr(read_at, 1, 7) = ?
       ORDER BY read_at`,
      [userId, month],
    )
    .map((r) => ({ date: r.date, bookOrder: r.book_order, chapter: r.chapter }));
  const verses = driver
    .all<{ date: string; book_order: number; chapter: number; verse: number }>(
      `SELECT substr(read_at, 1, 10) AS date, book_order, chapter, verse
       FROM verse_log
       WHERE user_id = ? AND read = 1 AND read_at IS NOT NULL AND substr(read_at, 1, 7) = ?
       ORDER BY read_at`,
      [userId, month],
    )
    .map((r) => ({ date: r.date, bookOrder: r.book_order, chapter: r.chapter, verse: r.verse }));
  return { chapters, verses };
}

// ---- 계정 탈퇴 (로컬 쪽) ----

/**
 * 이 기기에서 한 사용자의 기록을 모두 지운다 (회원 탈퇴의 로컬 절반).
 *
 * 표 목록은 reassignUser와 **같은 REASSIGN_TABLES**를 쓴다. 사용자별 표가 하나 늘었을 때
 * 이관에는 넣고 삭제에는 빠뜨리면, 탈퇴한 계정의 메모가 기기에 남아 다음 사람이 읽는다.
 *
 * 동기화 커서(sync_meta)도 비운다. 커서는 기기 전체에 하나뿐이어서, 지우지 않으면 다음에
 * 만든 계정이 "그 시각 이후 바뀐 행"만 내려받아 그 전의 서버 기록을 영원히 못 본다.
 *
 * 본문 캐시(verse_cache)는 남긴다 — 계정에 딸린 것이 아니라 역본 본문이다.
 *
 * 서버 삭제가 성공한 뒤에만 부를 것 (src/services/accountService.ts). 순서를 뒤집으면
 * 서버에 남은 계정의 기록을 기기에서만 잃는다.
 */
export function deleteUserData(driver: SqliteDriver, userId: string): void {
  withTransaction(driver, () => {
    for (const { table } of REASSIGN_TABLES) {
      driver.run(`DELETE FROM ${table} WHERE user_id = ?`, [userId]);
    }
    driver.run('DELETE FROM sync_meta');
  });
}
