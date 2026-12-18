// QT의 동기화 경로 (Infrastructure). FR-30.
//
// 메모·하이라이트와 같은 규칙이다: dirty 행을 올리고(markSynced), 서버 행은 last-write-wins로
// 머지하되 아직 못 보낸 로컬 변경(dirty=1)은 덮지 않는다. 키가 (user_id, qt_on) 하나라
// 그 규칙을 그대로 쓸 수 있다 — 왜 하루 한 편인지는 src/domain/qt.ts에 적어 두었다.
//
// 읽기·쓰기는 qtRepo에 있다.

import { type QtFields, isQtDate, isQtEmpty, normalizeQtFields } from '../domain/qt';
import { SqliteDriver } from './driver';
import { qtEntryKey } from './qtRepo';
import { DirtyRow, MergeResult, SyncedRow } from './syncTypes';

/**
 * 서버에 오가는 QT 한 편 — 여섯 칸 모두.
 * 지운 글은 여섯 칸이 빈 문자열이다: 지웠다는 사실만 남기고 내용은 버린다.
 */
export interface RemoteQtEntry extends QtFields {
  userId: string;
  qtOn: string;
  /** 비어 있으면 혼자 쓴 글 */
  sharedGroupId: string;
  deleted: boolean;
  updatedAt: string;
}

interface QtSyncRow {
  id: string;
  user_id: string;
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
  deleted: number;
  dirty: number;
}

/** 미동기화 QT (지운 글도 올린다 — 지운 사실이 다른 기기에 가야 한다) */
export function getDirtyQtEntries(
  driver: SqliteDriver,
  userId: string,
): Array<DirtyRow<RemoteQtEntry>> {
  return driver
    .all<QtSyncRow>('SELECT * FROM qt_entry WHERE user_id = ? AND dirty = 1', [userId])
    .map((r) => ({
      id: r.id,
      row: {
        userId: r.user_id,
        qtOn: r.qt_on,
        // 지운 글은 일곱 칸을 모두 비워 보낸다 — 지운 사실만 가면 된다
        ...(r.deleted === 1
          ? {
              verseRef: '',
              title: '',
              summary: '',
              question: '',
              body: '',
              application: '',
              prayer: '',
            }
          : {
              verseRef: r.verse_ref,
              title: r.title,
              summary: r.summary,
              question: r.question,
              body: r.body,
              application: r.application,
              prayer: r.prayer,
            }),
        sharedGroupId: r.shared_group_id,
        deleted: r.deleted === 1,
        updatedAt: r.updated_at,
      },
    }));
}

/**
 * 동기화 완료 표시 — 보낸 그 판(updated_at)이 그대로인 행만.
 * 전송을 기다리는 동안 사용자가 글을 고쳤다면 그 변경은 아직 안 올라갔다.
 */
export function markQtEntriesSynced(driver: SqliteDriver, rows: readonly SyncedRow[]): void {
  for (const row of rows) {
    driver.run('UPDATE qt_entry SET dirty = 0 WHERE id = ? AND updated_at = ?', [
      row.id,
      row.updatedAt,
    ]);
  }
}

const QT_MERGE_SQL = `
INSERT INTO qt_entry
  (id, user_id, qt_on, verse_ref, title, summary, question, body, application, prayer,
   shared_group_id, updated_at, deleted, dirty)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
ON CONFLICT (user_id, qt_on) DO UPDATE SET
  verse_ref = excluded.verse_ref,
  title = excluded.title,
  summary = excluded.summary,
  question = excluded.question,
  body = excluded.body,
  application = excluded.application,
  prayer = excluded.prayer,
  shared_group_id = excluded.shared_group_id,
  updated_at = excluded.updated_at,
  deleted = excluded.deleted,
  dirty = 0
`;

/**
 * 서버 QT 한 편을 로컬에 머지.
 *
 * - 로컬 없음 → 삽입 (dirty=0)
 * - 로컬 dirty=1 → 보호(스킵). 먼저 push해야 한다
 * - 더 최신이면 적용. 시각이 같으면 **글이 있는 쪽**이 이긴다 —
 *   사람이 쓴 글을 잃는 쪽이 지운 상태를 하루 늦게 받는 쪽보다 아프다
 *
 * 일곱 칸을 로컬 규칙으로 다시 다듬는다: 모두 비면 "지움"이고 상한을 넘는 글은 자른다 —
 * 서버를 믿고 그대로 넣으면 상한이 로컬에만 있는 셈이 된다.
 *
 * 달력에 없는 날짜는 받지 않는다. 그런 행을 넣으면 목록 정렬 끝에 영영 남는다.
 */
export function mergeRemoteQtEntry(driver: SqliteDriver, remote: RemoteQtEntry): MergeResult {
  if (!isQtDate(remote.qtOn)) return 'skipped';

  const local = driver.get<QtSyncRow>('SELECT * FROM qt_entry WHERE user_id = ? AND qt_on = ?', [
    remote.userId,
    remote.qtOn,
  ]);
  const fields = normalizeQtFields(remote);
  // 서버가 지웠다고 했거나 일곱 칸이 모두 비었으면 지운 것이다
  const gone = remote.deleted || isQtEmpty(fields);
  const blank: QtFields = {
    verseRef: '',
    title: '',
    summary: '',
    question: '',
    body: '',
    application: '',
    prayer: '',
  };
  const kept = gone ? blank : fields;
  const apply = (): void => {
    driver.run(QT_MERGE_SQL, [
      qtEntryKey(remote.userId, remote.qtOn),
      remote.userId,
      remote.qtOn,
      kept.verseRef,
      kept.title,
      kept.summary,
      kept.question,
      kept.body,
      kept.application,
      kept.prayer,
      typeof remote.sharedGroupId === 'string' ? remote.sharedGroupId : '',
      remote.updatedAt,
      gone ? 1 : 0,
    ]);
  };

  if (local === undefined) {
    apply();
    return 'inserted';
  }
  if (local.dirty === 1) return 'skipped'; // 로컬 미전송 변경 보호
  if (remote.updatedAt > local.updated_at) {
    apply();
    return 'updated';
  }
  if (remote.updatedAt === local.updated_at && local.deleted === 1 && !gone) {
    apply();
    return 'updated';
  }
  return 'skipped';
}
