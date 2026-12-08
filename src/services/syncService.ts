// 동기화 서비스 (Application). 오프라인 우선: 로컬을 먼저 push(미전송 보호),
// 그다음 pull로 서버 변경을 머지(last-write-wins). 설계 §2.3.

import { completedCycles } from '../domain/cycle';
import { BIBLE_VERSIONS } from '../types/bible';
import { SqliteDriver } from '../db/driver';
import {
  getDirtyReadingRows,
  getLastSynced,
  getReadingEntries,
  markReadingLogsSynced,
  mergeRemoteReadingLog,
  MergeResult,
  setLastSynced,
  upsertCycleState,
} from '../db/readingRepo';
import { RemoteApi } from './remote';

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

/**
 * 로컬 dirty 행을 서버로 전송하고 동기화 완료 표시. 전송한 행 수 반환.
 * 중간에 실패하면 거기까지는 남고(표시된 묶음은 다시 안 보낸다) 오류를 올린다 —
 * 다음 동기화가 남은 묶음부터 이어 간다.
 */
export async function pushDirty(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
): Promise<number> {
  const rows = getDirtyReadingRows(driver, userId);
  if (rows.length === 0) return 0;
  let pushed = 0;
  for (let start = 0; start < rows.length; start += PUSH_CHUNK) {
    const chunk = rows.slice(start, start + PUSH_CHUNK);
    await remote.pushReadingLogs(chunk.map(({ id: _id, ...r }) => r));
    markReadingLogsSynced(
      driver,
      chunk.map((r) => ({ id: r.id, updatedAt: r.updatedAt })),
    );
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
export async function pull(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
): Promise<PullResult> {
  const entity = readingLogEntity();
  const since = getLastSynced(driver, entity);
  const { rows, maxUpdatedAt } = await remote.pullReadingLogs(userId, since);

  const tally: Record<MergeResult, number> = { inserted: 0, updated: 0, skipped: 0 };
  for (const r of rows) {
    tally[mergeRemoteReadingLog(driver, r)] += 1;
  }
  // 커서는 서버가 알려 준 값(버린 행 포함)으로 민다 — 내려받은 행만 보면
  // 모르는 역본 행이 묶음 끝에 있을 때 커서가 멈춘다
  const next = maxUpdatedAt !== null && (since === null || maxUpdatedAt > since) ? maxUpdatedAt : since;
  if (next !== null) setLastSynced(driver, entity, next);

  return { pulled: rows.length, ...tally };
}

/**
 * 회독 상태 재계산·저장 (도메인 기준). 완독 회차 = 1,189장 채운 회차 수, 현재 = 완독 + 1.
 * 회차는 역본별이므로 역본마다 따로 센다 — 개역한글을 완독해도 WEB은 아직 1회차다.
 */
export function recomputeCycleState(driver: SqliteDriver, userId: string, now: string): void {
  for (const version of BIBLE_VERSIONS) {
    const entries = getReadingEntries(driver, userId, version);
    // 읽은 적 없는 역본에 빈 회차 행을 만들지 않는다 (없으면 기본값 1회차로 읽힌다)
    if (entries.length === 0) continue;
    const completed = completedCycles(entries);
    upsertCycleState(driver, userId, version, { currentCycle: completed + 1, completedCycles: completed }, now);
  }
}

export interface SyncResult {
  pushed: number;
  pull: PullResult;
}

/** 전체 동기화: push(로컬 우선) → pull(머지) → 회차 재계산. */
export async function sync(
  driver: SqliteDriver,
  remote: RemoteApi,
  userId: string,
  now: string,
): Promise<SyncResult> {
  const pushed = await pushDirty(driver, remote, userId);
  const pullResult = await pull(driver, remote, userId);
  recomputeCycleState(driver, userId, now);
  return { pushed, pull: pullResult };
}
