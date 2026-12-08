// RemoteApi 구현체 (Supabase). 동기화 로직(src/services/syncService)은 이 구현에
// 의존하지 않고 RemoteApi 인터페이스만 사용 → 백엔드 교체 가능.

import { RemoteReadingLog } from '../../src/db/readingRepo';
import { isBibleVersion } from '../../src/types/bible';
import { RemoteApi, RemotePullPage } from '../../src/services/remote';
import { getSupabase } from '../supabase';

interface ReadingLogRow {
  user_id: string;
  version: string;
  cycle: number;
  book_order: number;
  chapter: number;
  read: boolean;
  read_at: string | null;
  source: string;
  updated_at: string;
}

function toRow(r: RemoteReadingLog): ReadingLogRow {
  return {
    user_id: r.userId,
    version: r.version,
    cycle: r.cycle,
    book_order: r.bookOrder,
    chapter: r.chapter,
    read: r.read,
    read_at: r.readAt,
    source: r.source ?? 'manual',
    updated_at: r.updatedAt,
  };
}

/**
 * 서버 행 → 도메인 행. 아는 역본이 아니면 null을 돌려 그 행을 버린다.
 * 서버의 version은 TEXT라 '모르는 역본'('') 행과 미래 버전 앱이 올린 역본이 섞여 있을 수 있다.
 * 그런 행을 개역한글로 바꿔 읽으면 안 읽은 장이 읽음으로 들어오므로 건너뛴다 —
 * 그 역본을 아는 앱 버전이 제대로 내려받는다.
 */
function fromRow(row: ReadingLogRow): RemoteReadingLog | null {
  if (!isBibleVersion(row.version)) return null;
  return {
    userId: row.user_id,
    version: row.version,
    cycle: row.cycle,
    bookOrder: row.book_order,
    chapter: row.chapter,
    read: row.read,
    readAt: row.read_at,
    updatedAt: row.updated_at,
    source: row.source,
  };
}

export function createSupabaseRemote(): RemoteApi {
  return {
    async pushReadingLogs(rows: RemoteReadingLog[]): Promise<void> {
      if (rows.length === 0) return;
      const supabase = getSupabase();
      if (!supabase) throw new Error('Supabase not configured');
      const { error } = await supabase
        .from('brt_reading_log')
        .upsert(rows.map(toRow), { onConflict: 'user_id,version,cycle,book_order,chapter' });
      if (error) throw new Error(`pushReadingLogs failed: ${error.message}`);
    },

    async pullReadingLogs(userId: string, since: string | null): Promise<RemotePullPage> {
      const supabase = getSupabase();
      if (!supabase) throw new Error('Supabase not configured');
      let query = supabase.from('brt_reading_log').select('*').eq('user_id', userId);
      if (since !== null) query = query.gt('updated_at', since);
      const { data, error } = await query;
      if (error) throw new Error(`pullReadingLogs failed: ${error.message}`);
      const fetched = data as ReadingLogRow[];
      // 커서는 버린 행까지 세어 전진시킨다 — 모르는 역본 행이 가장 늦은 행이면
      // 커서가 그 자리에 멈춰 매번 같은 이력을 다시 받는다
      let maxUpdatedAt: string | null = null;
      for (const row of fetched) {
        if (maxUpdatedAt === null || row.updated_at > maxUpdatedAt) maxUpdatedAt = row.updated_at;
      }
      const rows = fetched.map(fromRow).filter((r): r is RemoteReadingLog => r !== null);
      return { rows, maxUpdatedAt };
    },
  };
}
