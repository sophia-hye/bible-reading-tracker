// QT 읽기·쓰기 (Infrastructure). FR-30.
//
// 화면이 쓰는 함수만 둔다. 동기화가 쓰는 함수는 qtSyncRepo에 있다 — 메모가 noteRepo와
// noteSyncRepo로 나뉜 것과 같은 이유다(한 파일에 섞으면 어느 쪽 규칙인지 읽히지 않는다).

import { isQtDate, isQtEmpty, normalizeQtFields, type QtFields } from '../domain/qt';
import { SqliteDriver } from './driver';

/** 화면에 내보내는 QT 한 편 — 여섯 칸 + 날짜 (src/domain/qt.ts QtFields) */
export interface QtEntry extends QtFields {
  qtOn: string;
  /** 비어 있으면 혼자 쓴 글. 그룹에 나눴으면 그 그룹 id */
  sharedGroupId: string;
  updatedAt: string;
}

export interface SaveQtInput extends Partial<QtFields> {
  userId: string;
  qtOn: string;
  now: string;
}

export interface QtRef {
  userId: string;
  qtOn: string;
  now: string;
}

export interface SetQtSharedInput extends QtRef {
  groupId: string;
}

interface QtRow {
  qt_on: string;
  verse_ref: string;
  title: string;
  summary: string;
  question: string;
  body: string;
  application: string;
  prayer: string;
  shared_group_id: string;
  updated_at: string;
}

/** 읽을 때마다 똑같이 적는 칸 목록 — 한 군데서만 고치도록 */
const QT_COLUMNS =
  'qt_on, verse_ref, title, summary, question, body, application, prayer, shared_group_id, updated_at';

export function qtEntryKey(userId: string, qtOn: string): string {
  return `${userId}:${qtOn}`;
}

const QT_UPSERT_SQL = `
INSERT INTO qt_entry
  (id, user_id, qt_on, verse_ref, title, summary, question, body, application, prayer,
   shared_group_id, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 0, 1)
ON CONFLICT (user_id, qt_on) DO UPDATE SET
  verse_ref = excluded.verse_ref,
  title = excluded.title,
  summary = excluded.summary,
  question = excluded.question,
  body = excluded.body,
  application = excluded.application,
  prayer = excluded.prayer,
  updated_at = excluded.updated_at,
  deleted = 0,
  dirty = 1
`;

/**
 * QT 저장 (멱등). 하루에 한 편이므로 같은 날 다시 쓰면 그 글을 고친 것이다.
 *
 * 빈 글은 저장하지 않고 **지움으로 읽는다** — 글을 다 지우고 나간 사람에게 빈 글 한 편이
 * 목록에 남아 있을 이유가 없다. 달력에 없는 날짜(2026-02-30 같은)는 조용히 버린다:
 * 저장해 봐야 영영 정렬 끝에 남는 유령 행이 된다.
 *
 * 나눈 표시(shared_group_id)는 여기서 건드리지 않는다 — 글을 고쳤다고 나눈 사실이
 * 없어지지도, 생기지도 않는다. ON CONFLICT 갱신 목록에 그 칸이 없는 이유다.
 */
export function saveQtEntry(driver: SqliteDriver, input: SaveQtInput): void {
  const { userId, qtOn, now } = input;
  if (!isQtDate(qtOn)) return;
  const fields = normalizeQtFields(input);
  if (isQtEmpty(fields)) {
    deleteQtEntry(driver, { userId, qtOn, now });
    return;
  }
  driver.run(QT_UPSERT_SQL, [
    qtEntryKey(userId, qtOn),
    userId,
    qtOn,
    fields.verseRef,
    fields.title,
    fields.summary,
    fields.question,
    fields.body,
    fields.application,
    fields.prayer,
    now,
  ]);
}

/**
 * QT 지우기 (soft-delete). 지운 사실만 남기고 **일곱 칸을 모두 버린다** —
 * 지운 글이 DB에 남아 있으면 기기를 넘겨준 뒤에도 읽을 수 있다(setChapterNote와 같은 판단).
 *
 * 없는 글을 지우면 아무 일도 일어나지 않는다. 지운 적 없는 날을 "지웠다"고 서버에 올려
 * 다른 기기에서 멀쩡한 글을 지우게 만들 이유가 없다.
 */
export function deleteQtEntry(driver: SqliteDriver, ref: QtRef): void {
  driver.run(
    `UPDATE qt_entry
       SET verse_ref = '', title = '', summary = '', question = '', body = '',
           application = '', prayer = '',
           deleted = 1, updated_at = ?, dirty = 1
     WHERE user_id = ? AND qt_on = ?`,
    [ref.now, ref.userId, ref.qtOn],
  );
}

/**
 * 그룹에 나눴다고 적어 둔다.
 *
 * 나눈 사본은 서버의 brt_post(kind='qt')로 가고, 글 자체는 여기 남는다. 이 칸은 "이미
 * 나눴다"를 화면이 알기 위한 것이다 — 없으면 두 번 눌러 같은 글이 두 번 올라간다.
 *
 * 나눈 뒤에 비로소 적는다(올리기 전이 아니라): 올리다 실패했는데 나눴다고 적어 두면
 * 화면은 올라갔다고 하는데 그룹에는 없는 상태가 된다.
 */
export function setQtShared(driver: SqliteDriver, input: SetQtSharedInput): void {
  driver.run(
    `UPDATE qt_entry
       SET shared_group_id = ?, updated_at = ?, dirty = 1
     WHERE user_id = ? AND qt_on = ? AND deleted = 0`,
    [input.groupId, input.now, input.userId, input.qtOn],
  );
}

export function getQtEntry(driver: SqliteDriver, userId: string, qtOn: string): QtEntry | null {
  const row = driver.get<QtRow>(
    `SELECT ${QT_COLUMNS} FROM qt_entry WHERE user_id = ? AND qt_on = ? AND deleted = 0`,
    [userId, qtOn],
  );
  return row === undefined ? null : toEntry(row);
}

/** 내 QT 전부, 최근 날짜가 앞에. 지운 글은 빠진다 */
export function listQtEntries(driver: SqliteDriver, userId: string): QtEntry[] {
  return driver
    .all<QtRow>(
      `SELECT ${QT_COLUMNS} FROM qt_entry
        WHERE user_id = ? AND deleted = 0
        ORDER BY qt_on DESC`,
      [userId],
    )
    .map(toEntry);
}

function toEntry(row: QtRow): QtEntry {
  return {
    qtOn: row.qt_on,
    verseRef: row.verse_ref,
    title: row.title,
    summary: row.summary,
    question: row.question,
    body: row.body,
    application: row.application,
    prayer: row.prayer,
    sharedGroupId: row.shared_group_id,
    updatedAt: row.updated_at,
  };
}
