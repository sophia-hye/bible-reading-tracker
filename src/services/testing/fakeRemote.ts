// Test-only in-memory RemoteApi simulating a server with last-write-wins.
// Shared across multiple local drivers to emulate multi-device sync.
//
// 네 표(읽음 기록·메모·하이라이트·QT)가 같은 규칙으로 돌고 동률 판정만 다르다 —
// 실제 서버(Postgres upsert)도 그 규칙이다.

import { RemoteReadingLog } from '../../db/readingRepo';
import { RemoteChapterNote, RemoteVerseHighlight } from '../../db/noteSyncRepo';
import { RemoteQtEntry } from '../../db/qtSyncRepo';
import { RemoteApi, RemotePullPage } from '../remote';

interface ServerSide<T> {
  apply(row: T): void;
  page(userId: string, since: string | null): RemotePullPage<T>;
  all(): T[];
}

/**
 * 가짜 서버의 한 표.
 *
 * `tie`는 updated_at이 같을 때만 묻는다 — 들어온 행이 이기면 true.
 * 가짜 서버는 아는 역본만 담으므로 버리는 행이 없다 — 커서는 받은 행의 최댓값이다.
 */
function serverTable<T extends { userId: string; updatedAt: string }>(
  key: (row: T) => string,
  tie: (incoming: T, existing: T) => boolean,
): ServerSide<T> {
  const store = new Map<string, T>();
  return {
    apply(row: T): void {
      const existing = store.get(key(row));
      if (
        existing === undefined ||
        row.updatedAt > existing.updatedAt ||
        (row.updatedAt === existing.updatedAt && tie(row, existing))
      ) {
        store.set(key(row), { ...row });
      }
    },
    page(userId: string, since: string | null): RemotePullPage<T> {
      const rows = [...store.values()]
        .filter((r) => r.userId === userId && (since === null || r.updatedAt > since))
        .map((r) => ({ ...r }));
      const maxUpdatedAt = rows.reduce<string | null>(
        (max, r) => (max === null || r.updatedAt > max ? r.updatedAt : max),
        null,
      );
      return { rows, maxUpdatedAt };
    },
    all(): T[] {
      return [...store.values()].map((r) => ({ ...r }));
    },
  };
}

export interface FakeRemote extends RemoteApi {
  seed(rows: RemoteReadingLog[]): void;
  rows(): RemoteReadingLog[];
  seedNotes(rows: RemoteChapterNote[]): void;
  notes(): RemoteChapterNote[];
  seedHighlights(rows: RemoteVerseHighlight[]): void;
  highlights(): RemoteVerseHighlight[];
  seedQt(rows: RemoteQtEntry[]): void;
  qt(): RemoteQtEntry[];
}

export function createFakeRemote(): FakeRemote {
  const logs = serverTable<RemoteReadingLog>(
    (r) => `${r.userId}:${r.version}:${r.cycle}:${r.bookOrder}:${r.chapter}`,
    // 동률이면 read=true 우선 (진도를 잃지 않는다)
    (incoming, existing) => incoming.read && !existing.read,
  );
  const notes = serverTable<RemoteChapterNote>(
    (r) => `${r.userId}:${r.bookOrder}:${r.chapter}`,
    // 동률이면 내용이 있는 쪽 우선 (사람이 쓴 글을 잃지 않는다)
    (incoming, existing) => !incoming.deleted && existing.deleted,
  );
  const highlights = serverTable<RemoteVerseHighlight>(
    (r) => `${r.userId}:${r.bookOrder}:${r.chapter}:${r.verse}`,
    (incoming, existing) => !incoming.deleted && existing.deleted,
  );
  const qtEntries = serverTable<RemoteQtEntry>(
    (r) => `${r.userId}:${r.qtOn}`,
    (incoming, existing) => !incoming.deleted && existing.deleted,
  );

  return {
    async pushReadingLogs(rows: RemoteReadingLog[]): Promise<void> {
      rows.forEach(logs.apply);
    },
    async pullReadingLogs(userId: string, since: string | null) {
      return logs.page(userId, since);
    },
    async pushChapterNotes(rows: RemoteChapterNote[]): Promise<void> {
      rows.forEach(notes.apply);
    },
    async pullChapterNotes(userId: string, since: string | null) {
      return notes.page(userId, since);
    },
    async pushQtEntries(rows: RemoteQtEntry[]): Promise<void> {
      rows.forEach(qtEntries.apply);
    },
    async pullQtEntries(userId: string, since: string | null) {
      return qtEntries.page(userId, since);
    },
    async pushVerseHighlights(rows: RemoteVerseHighlight[]): Promise<void> {
      rows.forEach(highlights.apply);
    },
    async pullVerseHighlights(userId: string, since: string | null) {
      return highlights.page(userId, since);
    },
    seed(rows: RemoteReadingLog[]): void {
      rows.forEach(logs.apply);
    },
    rows(): RemoteReadingLog[] {
      return logs.all();
    },
    seedNotes(rows: RemoteChapterNote[]): void {
      rows.forEach(notes.apply);
    },
    notes(): RemoteChapterNote[] {
      return notes.all();
    },
    seedHighlights(rows: RemoteVerseHighlight[]): void {
      rows.forEach(highlights.apply);
    },
    highlights(): RemoteVerseHighlight[] {
      return highlights.all();
    },
    seedQt(rows: RemoteQtEntry[]): void {
      rows.forEach(qtEntries.apply);
    },
    qt(): RemoteQtEntry[] {
      return qtEntries.all();
    },
  };
}

/**
 * 읽음 기록 창구만 직접 쓰는 테스트용 서버. 메모·하이라이트·QT 창구는 빈 응답을 돌린다 —
 * 읽음 기록의 커서 동작만 보려는 테스트가 쓰지 않는 창구 여섯을 매번 적지 않도록.
 */
export function readingLogOnlyRemote(
  readingLog: Pick<RemoteApi, 'pushReadingLogs' | 'pullReadingLogs'>,
): RemoteApi {
  const emptyPage = async (): Promise<RemotePullPage<never>> => ({ rows: [], maxUpdatedAt: null });
  return {
    ...readingLog,
    async pushChapterNotes(): Promise<void> {},
    pullChapterNotes: emptyPage,
    async pushVerseHighlights(): Promise<void> {},
    pullVerseHighlights: emptyPage,
    async pushQtEntries(): Promise<void> {},
    pullQtEntries: emptyPage,
  };
}
