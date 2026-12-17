// 동기화 서비스 (Application). 오프라인 우선: 로컬을 먼저 push(미전송 보호),
// 그다음 pull로 서버 변경을 머지(last-write-wins). 설계 §2.3.
//
// 읽음 기록·메모·하이라이트가 같은 규칙으로 오간다. 규칙은 pushEntity/pullEntity 한 쌍에
// 한 번만 적고, 엔티티마다 다른 것(커서 키, 저장소 함수, 서버 창구)은 Syncable로 넘긴다 —
// 세 벌로 복사하면 한 쪽만 고치는 날 기기끼리 조용히 어긋난다.

import { completedCycles } from '../domain/cycle';
import { BIBLE_VERSIONS } from '../types/bible';
import { SqliteDriver } from '../db/driver';
import {
  getCycleState,
  getDirtyReadingRows,
  getLastSynced,
  getReadingEntries,
  markReadingLogsSynced,
  mergeRemoteReadingLog,
  setLastSynced,
  upsertCycleState,
} from '../db/readingRepo';
import { getDirtyQtEntries, markQtEntriesSynced, mergeRemoteQtEntry } from '../db/qtSyncRepo';
import {
  getDirtyChapterNotes,
  getDirtyVerseHighlights,
  markChapterNotesSynced,
  markVerseHighlightsSynced,
  mergeRemoteChapterNote,
  mergeRemoteVerseHighlight,
} from '../db/noteSyncRepo';
import { DirtyRow, MergeResult, SyncedRow } from '../db/syncTypes';
import { RemoteApi, RemotePullPage } from './remote';

/**
 * 동기화 커서의 키. **이 앱이 아는 역본 목록을 키에 넣는다.**
 *
 * pull은 모르는 역본 행을 버리면서도 커서를 그 행 뒤로 밀기 때문에(remote.ts),
 * 키가 고정이면 나중에 그 역본을 아는 판으로 올려도 이미 지나간 행을 다시 받을 길이 없다.
 * 역본이 늘면 키가 바뀌어 커서가 없는 상태가 되고, 그 한 번은 처음부터 다시 받는다 —
 * 머지가 멱등(LWW + dirty 보호)이라 다시 받아도 안전하다.
 */
function readingLogEntity(): string {
  return `reading_log:${[...BIBLE_VERSIONS].sort().join(',')}`;
}

/**
 * 한 번의 upsert로 보낼 행 수. 통독 한 회차는 1,189장이라 첫 로그인·오프라인 복귀 때
 * 밀린 행이 통째로 한 요청이 되면 타임아웃·용량 제한에 걸려 매번 같은 자리에서 실패한다.
 * 그러면 push가 끝나지 않으니 pull도 영원히 못 간다. 나눠 보내고 보낸 묶음씩 표시한다.
 */
const PUSH_CHUNK = 200;

/** 한 엔티티를 서버와 주고받는 데 필요한 것 전부 */
interface Syncable<T extends { updatedAt: string }> {
  /** 이 엔티티의 동기화 커서 키 */
  entity: string;
  dirtyRows: () => Array<DirtyRow<T>>;
  push: (rows: T[]) => Promise<void>;
  markSynced: (rows: readonly SyncedRow[]) => void;
  pull: (since: string | null) => Promise<RemotePullPage<T>>;
  merge: (row: T) => MergeResult;
}

/**
 * 로컬 dirty 행을 서버로 전송하고 동기화 완료 표시. 전송한 행 수 반환.
 * 중간에 실패하면 거기까지는 남고(표시된 묶음은 다시 안 보낸다) 오류를 올린다 —
 * 다음 동기화가 남은 묶음부터 이어 간다.
 */
async function pushEntity<T extends { updatedAt: string }>(spec: Syncable<T>): Promise<number> {
  const rows = spec.dirtyRows();
  if (rows.length === 0) return 0;
  let pushed = 0;
  for (let start = 0; start < rows.length; start += PUSH_CHUNK) {
    const chunk = rows.slice(start, start + PUSH_CHUNK);
    await spec.push(chunk.map((d) => d.row));
    spec.markSynced(chunk.map((d) => ({ id: d.id, updatedAt: d.row.updatedAt })));
    pushed += chunk.length;
  }
  return pushed;
}

export interface PullResult {
  pulled: number;
  inserted: number;
  updated: number;
  skipped: number;
}

/** 서버 변경(since 이후)을 pull해 로컬에 머지하고 동기화 커서 전진. */
async function pullEntity<T extends { updatedAt: string }>(
  driver: SqliteDriver,
  spec: Syncable<T>,
): Promise<PullResult> {
  const since = getLastSynced(driver, spec.entity);
  const { rows, maxUpdatedAt } = await spec.pull(since);

  const tally: Record<MergeResult, number> = { inserted: 0, updated: 0, skipped: 0 };
  for (const row of rows) {
    tally[spec.merge(row)] += 1;
  }
  // 커서는 서버가 알려 준 값(버린 행 포함)으로 민다 — 내려받은 행만 보면
  // 모르는 역본 행이 묶음 끝에 있을 때 커서가 멈춘다
  const next =
    maxUpdatedAt !== null && (since === null || maxUpdatedAt > since) ? maxUpdatedAt : since;
  if (next !== null) setLastSynced(driver, spec.entity, next);

  return { pulled: rows.length, ...tally };
}

// ---- 엔티티별 명세 ----

function readingLogSpec(driver: SqliteDriver, remote: RemoteApi, userId: string) {
  return {
    entity: readingLogEntity(),
    dirtyRows: () => getDirtyReadingRows(driver, userId),
    push: (rows) => remote.pushReadingLogs(rows),
    markSynced: (rows) => markReadingLogsSynced(driver, rows),
    pull: (since) => remote.pullReadingLogs(userId, since),
    merge: (row) => mergeRemoteReadingLog(driver, row),
  } satisfies Syncable<ReturnType<typeof getDirtyReadingRows>[number]['row']>;
}

/**
 * 메모·하이라이트의 커서 키에는 역본이 없다 — 이 둘은 역본을 가리지 않으므로
 * 역본이 늘어도 지나간 행을 다시 받을 이유가 없다 (readingLogEntity의 사정과 다르다).
 */
function chapterNoteSpec(driver: SqliteDriver, remote: RemoteApi, userId: string) {
  return {
    entity: 'chapter_note',
    dirtyRows: () => getDirtyChapterNotes(driver, userId),
    push: (rows) => remote.pushChapterNotes(rows),
    markSynced: (rows) => markChapterNotesSynced(driver, rows),
    pull: (since) => remote.pullChapterNotes(userId, since),
    merge: (row) => mergeRemoteChapterNote(driver, row),
  } satisfies Syncable<ReturnType<typeof getDirtyChapterNotes>[number]['row']>;
}

/** QT도 역본·회차를 가리지 않는다 — 커서 키에 역본이 없는 이유는 메모와 같다 */
function qtEntrySpec(driver: SqliteDriver, remote: RemoteApi, userId: string) {
  return {
    entity: 'qt_entry',
    dirtyRows: () => getDirtyQtEntries(driver, userId),
    push: (rows) => remote.pushQtEntries(rows),
    markSynced: (rows) => markQtEntriesSynced(driver, rows),
    pull: (since) => remote.pullQtEntries(userId, since),
    merge: (row) => mergeRemoteQtEntry(driver, row),
  } satisfies Syncable<ReturnType<typeof getDirtyQtEntries>[number]['row']>;
}

function verseHighlightSpec(driver: SqliteDriver, remote: RemoteApi, userId: string) {
  return {
    entity: 'verse_highlight',
    dirtyRows: () => getDirtyVerseHighlights(driver, userId),
    push: (rows) => remote.pushVerseHighlights(rows),
    markSynced: (rows) => markVerseHighlightsSynced(driver, rows),
    pull: (since) => remote.pullVerseHighlights(userId, since),
    merge: (row) => mergeRemoteVerseHighlight(driver, row),
  } satisfies Syncable<ReturnType<typeof getDirtyVerseHighlights>[number]['row']>;
}

// ---- 읽음 기록 (이름을 유지한다 — 화면·테스트가 이 두 함수를 따로 부른다) ----

export async function pushDirty(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
): Promise<number> {
  return pushEntity(readingLogSpec(driver, remote, userId));
}

export async function pull(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
): Promise<PullResult> {
  return pullEntity(driver, readingLogSpec(driver, remote, userId));
}

/** 한 엔티티의 왕복 — push가 먼저다(로컬 우선) */
export interface EntitySyncResult {
  pushed: number;
  pull: PullResult;
}

async function syncEntity<T extends { updatedAt: string }>(
  driver: SqliteDriver,
  spec: Syncable<T>,
): Promise<EntitySyncResult> {
  const pushed = await pushEntity(spec);
  return { pushed, pull: await pullEntity(driver, spec) };
}

/**
 * 회독 상태 재계산·저장 (도메인 기준). 완독 회차 = 1,189장 채운 회차 수.
 * 회차는 역본별이므로 역본마다 따로 센다 — 개역한글을 완독해도 WEB은 아직 1회차다.
 *
 * 현재 회차는 **내리지 않는다**(FR-59). 부분 목표를 한 바퀴 돌면 앱이 그 역본을 다음 회차로
 * 올리는데, 여기서 1,189장 기준으로 다시 계산해 덮어 버리면 그 사람이 새로 시작한 회차와
 * 거기 쌓은 기록이 화면에서 통째로 사라진다.
 */
export function recomputeCycleState(driver: SqliteDriver, userId: string, now: string): void {
  for (const version of BIBLE_VERSIONS) {
    const entries = getReadingEntries(driver, userId, version);
    // 읽은 적 없는 역본에 빈 회차 행을 만들지 않는다 (없으면 기본값 1회차로 읽힌다)
    if (entries.length === 0) continue;
    const completed = completedCycles(entries);
    const current = getCycleState(driver, userId, version).currentCycle;
    upsertCycleState(
      driver,
      userId,
      version,
      { currentCycle: Math.max(current, completed + 1), completedCycles: completed },
      now,
    );
  }
}

export interface SyncResult {
  pushed: number;
  pull: PullResult;
  notes: EntitySyncResult;
  highlights: EntitySyncResult;
  qt: EntitySyncResult;
}

/**
 * 전체 동기화: 읽음 기록(push → pull) → 메모 → 하이라이트 → QT → 회차 재계산.
 *
 * 읽음 기록이 먼저다. 메모 쪽이 터지면(서버에 표가 아직 없는 설치 등) 오류가 호출부로
 * 올라가는데, 그때 진도는 이미 올라가 있어야 한다. 커서도 엔티티마다 따로라 먼저 끝난
 * 쪽은 다음 동기화에서 같은 이력을 다시 받지 않는다.
 */
export async function sync(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
  now: string,
): Promise<SyncResult> {
  const pushed = await pushDirty(driver, remote, userId);
  const pullResult = await pull(driver, remote, userId);
  const notes = await syncEntity(driver, chapterNoteSpec(driver, remote, userId));
  const highlights = await syncEntity(driver, verseHighlightSpec(driver, remote, userId));
  const qt = await syncEntity(driver, qtEntrySpec(driver, remote, userId));
  recomputeCycleState(driver, userId, now);
  return { pushed, pull: pullResult, notes, highlights, qt };
}
