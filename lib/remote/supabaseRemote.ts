// RemoteApi 구현체 (Supabase). 동기화 로직(src/services/syncService)은 이 구현에
// 의존하지 않고 RemoteApi 인터페이스만 사용 → 백엔드 교체 가능.

import { RemoteReadingLog } from '../../src/db/readingRepo';
import { RemoteChapterNote, RemoteVerseHighlight } from '../../src/db/noteSyncRepo';
import type { DeviceSlot } from '../../src/domain/deviceKind';
import type { PremiumGrant } from '../../src/domain/premiumGrant';
import { isBibleVersion } from '../../src/types/bible';
import {
  RemoteAccountApi,
  RemoteApi,
  RemoteDeviceApi,
  RemotePremiumApi,
  RemotePullPage,
} from '../../src/services/remote';
import { getSupabase } from '../supabase';

interface ServerRow {
  updated_at: string;
}

interface ReadingLogRow extends ServerRow {
  user_id: string;
  version: string;
  cycle: number;
  book_order: number;
  chapter: number;
  read: boolean;
  read_at: string | null;
  source: string;
}

// 메모와 하이라이트가 함께 쓰는 좌표 — 역본도 회차도 없다 (src/domain/note.ts)
interface NoteKeyRow extends ServerRow {
  user_id: string;
  book_order: number;
  chapter: number;
  deleted: boolean;
}

interface ChapterNoteRow extends NoteKeyRow {
  /** 0이면 장 전체 메모 (FR-65) */
  verse: number;
  body: string;
}

interface VerseHighlightRow extends NoteKeyRow {
  verse: number;
  color: string;
}

/**
 * upsert에 넘길 수 있는 행. 제네릭으로 두면 supabase-js의 upsert 타입이 열 이름을
 * 좁히지 못해 통째로 거부한다 — 그래서 실제로 쓰는 표들의 합집합으로 못박는다.
 */
type PushRow = ReadingLogRow | ChapterNoteRow | VerseHighlightRow;

function toReadingLogRow(r: RemoteReadingLog): ReadingLogRow {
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
function fromReadingLogRow(row: ReadingLogRow): RemoteReadingLog | null {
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

function toChapterNoteRow(r: RemoteChapterNote): ChapterNoteRow {
  return {
    user_id: r.userId,
    book_order: r.bookOrder,
    chapter: r.chapter,
    verse: r.verse,
    body: r.body,
    deleted: r.deleted,
    updated_at: r.updatedAt,
  };
}

function toVerseHighlightRow(r: RemoteVerseHighlight): VerseHighlightRow {
  return {
    user_id: r.userId,
    book_order: r.bookOrder,
    chapter: r.chapter,
    verse: r.verse,
    color: r.color,
    deleted: r.deleted,
    updated_at: r.updatedAt,
  };
}

function client() {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
}

async function pushRows(
  table: string,
  onConflict: string,
  rows: readonly PushRow[],
  label: string,
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await client()
    .from(table)
    .upsert([...rows], { onConflict });
  if (error) throw new Error(`${label} failed: ${error.message}`);
}

/**
 * "내 행 중 since 이후 바뀐 것"을 긁어 도메인 행으로 바꾼다.
 *
 * 커서(maxUpdatedAt)는 **버린 행까지 세어** 전진시킨다 — map이 null을 돌린 행이 가장 늦은
 * 행이면 커서가 그 자리에 멈춰 매번 같은 이력을 다시 받는다.
 */
async function pullRows<Row extends ServerRow, T>(
  table: string,
  userId: string,
  since: string | null,
  map: (row: Row) => T | null,
  label: string,
): Promise<RemotePullPage<T>> {
  let query = client().from(table).select('*').eq('user_id', userId);
  if (since !== null) query = query.gt('updated_at', since);
  const { data, error } = await query;
  if (error) throw new Error(`${label} failed: ${error.message}`);
  const fetched = data as Row[];
  let maxUpdatedAt: string | null = null;
  for (const row of fetched) {
    if (maxUpdatedAt === null || row.updated_at > maxUpdatedAt) maxUpdatedAt = row.updated_at;
  }
  const rows = fetched.map(map).filter((r): r is T => r !== null);
  return { rows, maxUpdatedAt };
}

export function createSupabaseRemote(): RemoteApi & RemoteAccountApi & RemoteDeviceApi & RemotePremiumApi {
  return {
    /**
     * 결제 없이 준 프리미엄(supabase/migrations/0007_premium_grant.sql).
     * 본인 행만 보이므로(RLS) 대상을 따로 거르지 않는다. 행이 없으면 부여가 없는 것이다.
     */
    async premiumGrant(): Promise<PremiumGrant | null> {
      const { data, error } = await client()
        .from('brt_premium_grant')
        .select('until')
        .maybeSingle<{ until: string | null }>();
      if (error) throw new Error(`premiumGrant failed: ${error.message}`);
      return data === null ? null : { until: data.until };
    },

    /**
     * 이 기기를 등록한다(supabase/migrations/0005_device_limit.sql). 대상은 넘기지
     * 않는다 — 서버 함수가 토큰의 auth.uid()만 본다.
     */
    async claimDevice(id: string, kind: DeviceSlot): Promise<string | null> {
      const { data, error } = await client().rpc('brt_claim_device', {
        p_device: id,
        p_kind: kind,
      });
      if (error) throw new Error(`claimDevice failed: ${error.message}`);
      return typeof data === 'string' && data.length > 0 ? data : null;
    },

    /**
     * 서버에 등록된 기기. 본인 행만 보이므로(RLS) 대상을 따로 거르지 않는다.
     * 프로필 행이 아직 없으면 등록도 없다 — 그때는 null이다.
     */
    async registeredDevice(kind: DeviceSlot): Promise<string | null> {
      const { data, error } = await client()
        .from('brt_device')
        .select('device_id')
        .eq('kind', kind)
        .maybeSingle();
      if (error) throw new Error(`registeredDevice failed: ${error.message}`);
      const id: unknown = data?.device_id;
      return typeof id === 'string' && id.length > 0 ? id : null;
    },

    /**
     * 계정 삭제. 대상은 넘기지 않는다 — 서버 함수가 토큰의 auth.uid()만 본다
     * (supabase/migrations/0004_delete_account.sql).
     *
     * 이 마이그레이션을 적용하지 않은 프로젝트에서는 함수가 없다는 오류가 돌아오고,
     * 호출부는 그 오류를 그대로 사용자에게 보여 준다 — 지운 척하지 않는다.
     */
    async deleteAccount(): Promise<void> {
      const { error } = await client().rpc('brt_delete_account');
      if (error) throw new Error(`deleteAccount failed: ${error.message}`);
    },

    async pushReadingLogs(rows: RemoteReadingLog[]): Promise<void> {
      await pushRows(
        'brt_reading_log',
        'user_id,version,cycle,book_order,chapter',
        rows.map(toReadingLogRow),
        'pushReadingLogs',
      );
    },

    async pullReadingLogs(userId, since): Promise<RemotePullPage<RemoteReadingLog>> {
      return pullRows('brt_reading_log', userId, since, fromReadingLogRow, 'pullReadingLogs');
    },

    async pushChapterNotes(rows: RemoteChapterNote[]): Promise<void> {
      await pushRows(
        'brt_chapter_note',
        'user_id,book_order,chapter,verse',
        rows.map(toChapterNoteRow),
        'pushChapterNotes',
      );
    },

    async pullChapterNotes(userId, since): Promise<RemotePullPage<RemoteChapterNote>> {
      return pullRows<ChapterNoteRow, RemoteChapterNote>(
        'brt_chapter_note',
        userId,
        since,
        (row) => ({
          userId: row.user_id,
          bookOrder: row.book_order,
          chapter: row.chapter,
          verse: row.verse,
          body: row.body,
          deleted: row.deleted,
          updatedAt: row.updated_at,
        }),
        'pullChapterNotes',
      );
    },

    async pushVerseHighlights(rows: RemoteVerseHighlight[]): Promise<void> {
      await pushRows(
        'brt_verse_highlight',
        'user_id,book_order,chapter,verse',
        rows.map(toVerseHighlightRow),
        'pushVerseHighlights',
      );
    },

    // 색은 걸러내지 않는다 — 팔레트 밖 색도 그대로 보관하고 화면에 넣을 때 건너뛴다
    // (src/db/noteSyncRepo.ts의 RemoteVerseHighlight 주석)
    async pullVerseHighlights(userId, since): Promise<RemotePullPage<RemoteVerseHighlight>> {
      return pullRows<VerseHighlightRow, RemoteVerseHighlight>(
        'brt_verse_highlight',
        userId,
        since,
        (row) => ({
          userId: row.user_id,
          bookOrder: row.book_order,
          chapter: row.chapter,
          verse: row.verse,
          color: row.color,
          deleted: row.deleted,
          updatedAt: row.updated_at,
        }),
        'pullVerseHighlights',
      );
    },
  };
}
