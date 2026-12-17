// 메모·하이라이트 저장소 (Infrastructure). FR-22.
//
// 읽음 기록(readingRepo)과 달리 키에 역본·회차가 없다 — 왜인지는 src/domain/note.ts에 있다.
// 지우기는 행 삭제가 아니라 soft-delete다(읽음 기록의 read=0과 같은 이유: 지운 사실도
// 나중에 동기화되어야 하고, 기기 둘이 어긋났을 때 "없음"과 "지웠음"은 다르다).
//
// 아직 동기화 경로는 reading_log 하나뿐이다(분석서 G-1). 그래서 이 표의 dirty는 쓰이지
// 않지만 행마다 세워 둔다 — 동기화를 붙일 때 스키마를 또 바꾸지 않도록.

import {
  HighlightColor,
  isHighlightColor,
  normalizeNoteBody,
} from "../domain/note";
import { SqliteDriver } from "./driver";

/** 메모·하이라이트가 붙는 자리 — 장까지 */
export interface NoteRef {
  userId: string;
  bookOrder: number;
  chapter: number;
}

/**
 * 메모 한 건의 자리. `verse`가 0이면 **장 전체 메모**, 1 이상이면 그 절의 메모다 (FR-65).
 */
export interface NoteAt extends NoteRef {
  verse: number;
}

/** 장 전체 메모를 가리키는 절 번호 */
export const WHOLE_CHAPTER = 0;

export interface SetChapterNoteInput extends NoteAt {
  /** 빈 글은 "지움"으로 읽는다 */
  body: string;
  /** ISO timestamp */
  now: string;
}

export interface ChapterNote extends NoteAt {
  body: string;
  updatedAt: string;
}

export interface SetVerseHighlightInput extends NoteRef {
  verse: number;
  /** null이면 하이라이트를 뗀다 */
  color: HighlightColor | null;
  now: string;
}

export function chapterNoteKey(
  userId: string,
  bookOrder: number,
  chapter: number,
  verse: number,
): string {
  return `${userId}:${bookOrder}:${chapter}:${verse}`;
}

export function verseHighlightKey(
  userId: string,
  bookOrder: number,
  chapter: number,
  verse: number,
): string {
  return `${userId}:${bookOrder}:${chapter}:${verse}`;
}

const NOTE_UPSERT_SQL = `
INSERT INTO chapter_note (id, user_id, book_order, chapter, verse, body, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
ON CONFLICT (user_id, book_order, chapter, verse) DO UPDATE SET
  body = excluded.body,
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  dirty = 1
`;

/**
 * 장 메모 저장 (멱등). 빈 글이면 soft-delete.
 *
 * 지울 때 body를 비워 두는 이유: 지운 메모의 글이 DB에 남아 있으면 기기를 넘겨준 뒤에도
 * 읽을 수 있다. "지웠다"는 사실만 남기고 내용은 버린다.
 */
export function setChapterNote(
  driver: SqliteDriver,
  input: SetChapterNoteInput,
): void {
  const { userId, bookOrder, chapter, verse, now } = input;
  const body = normalizeNoteBody(input.body);
  driver.run(NOTE_UPSERT_SQL, [
    chapterNoteKey(userId, bookOrder, chapter, verse),
    userId,
    bookOrder,
    chapter,
    verse,
    body ?? "",
    now,
    body === null ? 1 : 0,
  ]);
}

export function getChapterNote(
  driver: SqliteDriver,
  at: NoteAt,
): string | null {
  const row = driver.get<{ body: string }>(
    `SELECT body FROM chapter_note
     WHERE user_id = ? AND book_order = ? AND chapter = ? AND verse = ? AND deleted = 0`,
    [at.userId, at.bookOrder, at.chapter, at.verse],
  );
  // 빈 글은 메모가 없는 것과 같다 — deleted를 못 세운 행이 있어도 화면에 빈 카드를 띄우지 않는다
  return row === undefined || row.body.length === 0 ? null : row.body;
}

/**
 * 한 장에 적힌 절 메모들 — 절 번호로 찾아 쓴다 (본문 화면이 "메모 있음" 표시를 그린다).
 * 장 전체 메모(verse 0)도 함께 담는다.
 */
export function getChapterNotes(
  driver: SqliteDriver,
  ref: NoteRef,
): Record<number, string> {
  const rows = driver.all<{ verse: number; body: string }>(
    `SELECT verse, body FROM chapter_note
     WHERE user_id = ? AND book_order = ? AND chapter = ? AND deleted = 0 AND body <> ''`,
    [ref.userId, ref.bookOrder, ref.chapter],
  );
  const out: Record<number, string> = {};
  for (const row of rows) out[row.verse] = row.body;
  return out;
}

/** 메모 목록 — 성경 차례대로 (목록 화면·연말 리포트용) */
export function listChapterNotes(
  driver: SqliteDriver,
  userId: string,
): ChapterNote[] {
  return driver
    .all<{
      book_order: number;
      chapter: number;
      verse: number;
      body: string;
      updated_at: string;
    }>(
      `SELECT book_order, chapter, verse, body, updated_at FROM chapter_note
       WHERE user_id = ? AND deleted = 0 AND body <> ''
       ORDER BY book_order, chapter, verse`,
      [userId],
    )
    .map((r) => ({
      userId,
      bookOrder: r.book_order,
      chapter: r.chapter,
      verse: r.verse,
      body: r.body,
      updatedAt: r.updated_at,
    }));
}

/** 그어 둔 하이라이트 한 건의 자리와 색 */
export interface VerseHighlight extends NoteAt {
  color: HighlightColor;
  updatedAt: string;
}

/**
 * 그어 둔 하이라이트 목록 — 성경 차례대로.
 *
 * 색칠만 해 두고 다시 찾을 수 없으면 색칠한 보람이 없다. 세는 길(countVerseHighlights)만
 * 있고 보는 길이 없었다.
 *
 * 팔레트 밖 색은 걸러낸다 (getChapterHighlights와 같은 까닭).
 */
export function listVerseHighlights(
  driver: SqliteDriver,
  userId: string,
): VerseHighlight[] {
  return driver
    .all<{
      book_order: number;
      chapter: number;
      verse: number;
      color: string;
      updated_at: string;
    }>(
      `SELECT book_order, chapter, verse, color, updated_at FROM verse_highlight
       WHERE user_id = ? AND deleted = 0
       ORDER BY book_order, chapter, verse`,
      [userId],
    )
    .flatMap((r) =>
      isHighlightColor(r.color)
        ? [
            {
              userId,
              bookOrder: r.book_order,
              chapter: r.chapter,
              verse: r.verse,
              color: r.color,
              updatedAt: r.updated_at,
            },
          ]
        : [],
    );
}

/** 그어 둔 하이라이트 수 (배지용). 뗀 것은 세지 않는다 */
export function countVerseHighlights(
  driver: SqliteDriver,
  userId: string,
): number {
  const row = driver.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM verse_highlight WHERE user_id = ? AND deleted = 0",
    [userId],
  );
  return row?.n ?? 0;
}

const HIGHLIGHT_UPSERT_SQL = `
INSERT INTO verse_highlight (id, user_id, book_order, chapter, verse, color, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
ON CONFLICT (user_id, book_order, chapter, verse) DO UPDATE SET
  color = excluded.color,
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  dirty = 1
`;

/**
 * 절 하이라이트 설정 (멱등). color가 null이거나 팔레트 밖이면 뗀다.
 *
 * 팔레트 밖 값을 저장하지 않고 "뗀다"로 받는 이유: 거부하면 호출부마다 오류 처리를 달아야
 * 하는데, 하이라이트는 실패해도 되돌릴 것이 없는 가벼운 동작이다.
 */
export function setVerseHighlight(
  driver: SqliteDriver,
  input: SetVerseHighlightInput,
): void {
  const { userId, bookOrder, chapter, verse, now } = input;
  const color = isHighlightColor(input.color) ? input.color : null;
  driver.run(HIGHLIGHT_UPSERT_SQL, [
    verseHighlightKey(userId, bookOrder, chapter, verse),
    userId,
    bookOrder,
    chapter,
    verse,
    color ?? "",
    now,
    color === null ? 1 : 0,
  ]);
}

/**
 * 한 장의 하이라이트 — 절 번호 → 색.
 *
 * 팔레트 밖 색은 걸러낸다. 동기화나 수동 수정으로 들어온 값을 그대로 스타일에 넘기면
 * 본문 화면이 통째로 깨진다 — 말씀을 못 읽게 되는 대가가 너무 크다.
 */
export function getChapterHighlights(
  driver: SqliteDriver,
  ref: NoteRef,
): Record<number, HighlightColor> {
  const rows = driver.all<{ verse: number; color: string }>(
    `SELECT verse, color FROM verse_highlight
     WHERE user_id = ? AND book_order = ? AND chapter = ? AND deleted = 0`,
    [ref.userId, ref.bookOrder, ref.chapter],
  );
  const result: Record<number, HighlightColor> = {};
  for (const row of rows) {
    if (isHighlightColor(row.color)) result[row.verse] = row.color;
  }
  return result;
}
