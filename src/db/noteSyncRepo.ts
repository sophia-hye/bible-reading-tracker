// 메모·하이라이트의 동기화 경로 (Infrastructure). FR-22 + 분석서 G-1.
//
// 읽음 기록과 같은 규칙이다: dirty 행을 올리고(markSynced), 서버 행은 last-write-wins로
// 머지하되 아직 못 보낸 로컬 변경(dirty=1)은 덮지 않는다. 다른 점은 키에 역본·회차가
// 없다는 것뿐이다 (근거: src/domain/note.ts).
//
// 읽기·쓰기는 noteRepo에 있다. 화면이 쓰는 함수와 동기화가 쓰는 함수를 한 파일에 섞지 않는다.

import { normalizeNoteBody } from '../domain/note';
import { SqliteDriver } from './driver';
import { chapterNoteKey, verseHighlightKey } from './noteRepo';
import { DirtyRow, MergeResult, SyncedRow } from './syncTypes';

/** 서버에 오가는 장 메모 한 건 */
export interface RemoteChapterNote {
  userId: string;
  bookOrder: number;
  chapter: number;
  /** 0이면 장 전체 메모, 1 이상이면 그 절의 메모 (FR-65) */
  verse: number;
  /** 지운 메모는 빈 문자열 — 지웠다는 사실만 남기고 내용은 버린다 */
  body: string;
  deleted: boolean;
  updatedAt: string;
}

/**
 * 서버에 오가는 절 하이라이트 한 건.
 *
 * color를 HighlightColor로 좁히지 않는다 — 색을 더한 다음 판이 올린 행을 지금 판이
 * 내려받아도 값을 버리지 않고 그대로 보관해야 한다(그 판에서는 제대로 보인다).
 * 팔레트 밖 색은 화면에 넣기 전에 걸러진다 (noteRepo.getChapterHighlights).
 */
export interface RemoteVerseHighlight {
  userId: string;
  bookOrder: number;
  chapter: number;
  verse: number;
  color: string;
  deleted: boolean;
  updatedAt: string;
}

interface NoteRow {
  user_id: string;
  book_order: number;
  chapter: number;
  verse: number;
  body: string;
  updated_at: string;
  deleted: number;
  dirty: number;
}

interface HighlightRow extends Omit<NoteRow, 'body'> {
  color: string;
}

// ---- push ----

/** 미동기화 메모 (지운 메모도 올린다 — 지운 사실이 다른 기기에 가야 한다) */
export function getDirtyChapterNotes(
  driver: SqliteDriver,
  userId: string,
): Array<DirtyRow<RemoteChapterNote>> {
  return driver
    .all<
      NoteRow & { id: string }
    >('SELECT * FROM chapter_note WHERE user_id = ? AND dirty = 1', [userId])
    .map((r) => ({
      id: r.id,
      row: {
        userId: r.user_id,
        bookOrder: r.book_order,
        chapter: r.chapter,
        verse: r.verse,
        body: r.deleted === 1 ? '' : r.body,
        deleted: r.deleted === 1,
        updatedAt: r.updated_at,
      },
    }));
}

/** 미동기화 하이라이트 (뗀 하이라이트도 올린다) */
export function getDirtyVerseHighlights(
  driver: SqliteDriver,
  userId: string,
): Array<DirtyRow<RemoteVerseHighlight>> {
  return driver
    .all<
      HighlightRow & { id: string }
    >('SELECT * FROM verse_highlight WHERE user_id = ? AND dirty = 1', [userId])
    .map((r) => ({
      id: r.id,
      row: {
        userId: r.user_id,
        bookOrder: r.book_order,
        chapter: r.chapter,
        verse: r.verse,
        color: r.deleted === 1 ? '' : r.color,
        deleted: r.deleted === 1,
        updatedAt: r.updated_at,
      },
    }));
}

/**
 * 동기화 완료 표시 — 보낸 그 판(updated_at)이 그대로인 행만.
 * 전송을 기다리는 동안 사용자가 메모를 고쳤다면 그 변경은 아직 안 올라갔다
 * (readingRepo.markReadingLogsSynced와 같은 이유).
 */
export function markChapterNotesSynced(driver: SqliteDriver, rows: readonly SyncedRow[]): void {
  markSynced(driver, 'chapter_note', rows);
}

export function markVerseHighlightsSynced(driver: SqliteDriver, rows: readonly SyncedRow[]): void {
  markSynced(driver, 'verse_highlight', rows);
}

function markSynced(driver: SqliteDriver, table: string, rows: readonly SyncedRow[]): void {
  for (const row of rows) {
    driver.run(`UPDATE ${table} SET dirty = 0 WHERE id = ? AND updated_at = ?`, [
      row.id,
      row.updatedAt,
    ]);
  }
}

// ---- pull 머지 (LWW + dirty 보호) ----

const NOTE_MERGE_SQL = `
INSERT INTO chapter_note (id, user_id, book_order, chapter, verse, body, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
ON CONFLICT (user_id, book_order, chapter, verse) DO UPDATE SET
  body = excluded.body,
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  dirty = 0
`;

/**
 * 서버 메모 한 건을 로컬에 머지.
 *
 * - 로컬 없음 → 삽입 (dirty=0)
 * - 로컬 dirty=1 → 보호(스킵). 먼저 push해야 한다
 * - 더 최신이면 적용. 시각이 같으면 **내용이 있는 쪽**이 이긴다 —
 *   사람이 쓴 글을 잃는 쪽이 지운 상태를 하루 늦게 받는 쪽보다 아프다
 *
 * 본문은 로컬 규칙으로 다시 다듬는다(normalizeNoteBody): 빈 글은 "지움"이고,
 * 길이 상한을 넘는 글은 자른다 — 서버를 믿고 그대로 넣으면 상한이 로컬에만 있는 셈이 된다.
 */
export function mergeRemoteChapterNote(
  driver: SqliteDriver,
  remote: RemoteChapterNote,
): MergeResult {
  const local = driver.get<NoteRow>(
    `SELECT * FROM chapter_note
     WHERE user_id = ? AND book_order = ? AND chapter = ? AND verse = ?`,
    [remote.userId, remote.bookOrder, remote.chapter, remote.verse],
  );
  const body = remote.deleted ? null : normalizeNoteBody(remote.body);
  const apply = (): void => {
    driver.run(NOTE_MERGE_SQL, [
      chapterNoteKey(remote.userId, remote.bookOrder, remote.chapter, remote.verse),
      remote.userId,
      remote.bookOrder,
      remote.chapter,
      remote.verse,
      body ?? '',
      remote.updatedAt,
      body === null ? 1 : 0,
    ]);
  };
  return merge(local, remote.updatedAt, body !== null, apply);
}

const HIGHLIGHT_MERGE_SQL = `
INSERT INTO verse_highlight (id, user_id, book_order, chapter, verse, color, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
ON CONFLICT (user_id, book_order, chapter, verse) DO UPDATE SET
  color = excluded.color,
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  dirty = 0
`;

/** 서버 하이라이트 한 건을 로컬에 머지 (규칙은 메모와 같다) */
export function mergeRemoteVerseHighlight(
  driver: SqliteDriver,
  remote: RemoteVerseHighlight,
): MergeResult {
  const local = driver.get<HighlightRow>(
    'SELECT * FROM verse_highlight WHERE user_id = ? AND book_order = ? AND chapter = ? AND verse = ?',
    [remote.userId, remote.bookOrder, remote.chapter, remote.verse],
  );
  // 색이 비면 하이라이트가 없는 것과 같다 — deleted를 못 세운 서버 행도 "뗌"으로 읽는다
  const color = remote.deleted || typeof remote.color !== 'string' ? '' : remote.color;
  const apply = (): void => {
    driver.run(HIGHLIGHT_MERGE_SQL, [
      verseHighlightKey(remote.userId, remote.bookOrder, remote.chapter, remote.verse),
      remote.userId,
      remote.bookOrder,
      remote.chapter,
      remote.verse,
      color,
      remote.updatedAt,
      color.length === 0 ? 1 : 0,
    ]);
  };
  return merge(local, remote.updatedAt, color.length > 0, apply);
}

/** 두 표가 같은 판정을 쓴다 — 규칙이 한 쪽에서만 바뀌면 기기끼리 어긋난다 */
function merge(
  local: { updated_at: string; dirty: number; deleted: number } | undefined,
  remoteUpdatedAt: string,
  remoteHasContent: boolean,
  apply: () => void,
): MergeResult {
  if (local === undefined) {
    apply();
    return 'inserted';
  }
  if (local.dirty === 1) return 'skipped'; // 로컬 미전송 변경 보호
  if (remoteUpdatedAt > local.updated_at) {
    apply();
    return 'updated';
  }
  if (remoteUpdatedAt === local.updated_at && local.deleted === 1 && remoteHasContent) {
    apply();
    return 'updated';
  }
  return 'skipped';
}
