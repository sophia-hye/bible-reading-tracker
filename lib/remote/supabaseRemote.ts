// RemoteApi 구현체 (Supabase). 동기화 로직(src/services/syncService)은 이 구현에
// 의존하지 않고 RemoteApi 인터페이스만 사용 → 백엔드 교체 가능.

import { RemoteReadingLog } from '../../src/db/readingRepo';
import { RemoteChapterNote, RemoteVerseHighlight } from '../../src/db/noteSyncRepo';
import { RemoteQtEntry } from '../../src/db/qtSyncRepo';
import type { DeviceSlot } from '../../src/domain/deviceKind';
import type { PremiumGrant } from '../../src/domain/premiumGrant';
import type { GroupMemberStat } from '../../src/domain/groupProgress';
import type { PostSummary } from '../../src/domain/post';
import type { ReadingStat } from '../../src/domain/readingStat';
import type {
  ChallengeSummary,
  CreateChallengeInput,
  CreateGroupInput,
  GroupSummary,
} from '../../src/domain/group';
import { isBibleVersion } from '../../src/types/bible';
import {
  BlockedPerson,
  ReportedItem,
  RemoteAccountApi,
  RemoteApi,
  RemoteCommunityApi,
  RemoteDeviceApi,
  RemotePremiumApi,
  RemotePullPage,
  RemoteSettingsApi,
  RemoteUserSettings,
  SharedQtFields,
} from '../../src/services/remote';
import type { ReportDraft, ReportTarget } from '../../src/domain/report';
import { TERMS_UNKNOWN, type TermsState } from '../../src/domain/terms';

/** brt_terms_accepted가 돌려주는 행 */
interface TermsRow {
  version: string;
  accepted_at: string;
}

/** brt_my_reports가 돌려주는 행 */
interface ReportRow {
  target: string;
  target_id: string;
  reason: string;
  note: string | null;
  snapshot: string | null;
  author_nickname: string | null;
  created_at: string;
}

/** brt_my_blocks가 돌려주는 행 */
interface BlockRow {
  blocked_id: string;
  nickname: string | null;
  created_at: string;
}
import type { SharedQt } from '../../src/domain/sharedQt';
import { getSupabase } from '../supabase';

interface ServerRow {
  updated_at: string;
}

interface UserSettingsRow extends ServerRow {
  user_id: string;
  settings: Record<string, unknown> | null;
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
/** QT 한 편이 오가는 모양 — 역본도 회차도 없고 날짜 하나가 키다 (src/domain/qt.ts) */
/** brt_group_qt가 돌려주는 행 - 나눈 QT는 사본이라 dirty·deleted가 없다 */
interface SharedQtRow {
  id: string;
  author_id: string;
  author_nickname: string | null;
  verse_ref: string;
  title: string;
  summary: string;
  question: string;
  body: string;
  application: string;
  prayer: string;
  qt_on: string | null;
  created_at: string;
}

function toSharedQt(row: SharedQtRow): SharedQt {
  return {
    id: row.id,
    authorId: row.author_id,
    authorNickname: row.author_nickname,
    qtOn: row.qt_on,
    verseRef: row.verse_ref,
    title: row.title,
    summary: row.summary,
    question: row.question,
    body: row.body,
    application: row.application,
    prayer: row.prayer,
    createdAt: row.created_at,
  };
}

interface QtEntryRow extends ServerRow {
  user_id: string;
  qt_on: string;
  verse_ref: string;
  title: string | null;
  summary: string | null;
  question: string | null;
  /** 묵상 — 까닭은 src/domain/qt.ts의 QtFields에 적어 두었다 */
  body: string;
  application: string | null;
  prayer: string | null;
  shared_group_id: string | null;
  deleted: boolean;
}

type PushRow = ReadingLogRow | ChapterNoteRow | VerseHighlightRow | QtEntryRow | UserSettingsRow;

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

function toQtEntryRow(r: RemoteQtEntry): QtEntryRow {
  return {
    user_id: r.userId,
    qt_on: r.qtOn,
    verse_ref: r.verseRef,
    title: r.title,
    summary: r.summary,
    question: r.question,
    body: r.body,
    application: r.application,
    prayer: r.prayer,
    // 빈 문자열 대신 null로 보낸다 — 서버에서 "안 나눔"은 값이 없는 것이지 빈 글자가 아니다
    shared_group_id: r.sharedGroupId === '' ? null : r.sharedGroupId,
    deleted: r.deleted,
    updated_at: r.updatedAt,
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

interface GroupRow {
  id: string;
  name: string;
  invite_code: string;
  goal_kind: string;
  goal_chapters: number;
  goal_days: number | null;
  started_on: string;
  role: string;
  nickname: string;
  member_count: number;
  read_chapters: number;
  total_chapters: number;
  show_ranking: boolean;
}

interface MemberRow {
  user_id: string;
  nickname: string;
  role: string;
  start_chapters: number;
  chapters_total: number;
  chapters_month: number;
  streak: number;
  read_today: boolean;
  joined_at: string | null;
}

interface ChallengeRow {
  id: string;
  title: string;
  preset: string;
  target_chapters: number;
  days: number;
  started_on: string;
  member_count: number;
  joined: boolean;
  start_chapters: number;
}

interface PostRow {
  id: string;
  author_id: string;
  author_nickname: string | null;
  body: string;
  expires_on: string | null;
  answered_on: string | null;
  created_at: string;
  pray_count: number;
  i_prayed: boolean;
}

function toPostSummary(row: PostRow): PostSummary {
  return {
    id: row.id,
    authorId: row.author_id,
    authorNickname: row.author_nickname,
    body: row.body,
    expiresOn: row.expires_on,
    answeredOn: row.answered_on,
    createdAt: row.created_at,
    prayCount: row.pray_count,
    iPrayed: row.i_prayed,
  };
}

function toGroupSummary(row: GroupRow): GroupSummary {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    goalKind: row.goal_kind,
    goalChapters: row.goal_chapters,
    goalDays: row.goal_days,
    startedOn: row.started_on,
    role: row.role,
    nickname: row.nickname,
    memberCount: row.member_count,
    readChapters: row.read_chapters,
    totalChapters: row.total_chapters,
    // 옛 서버가 안 주면 순위를 쓰는 것으로 본다 - 전까지의 동작이다
    showRanking: row.show_ranking !== false,
  };
}

function toMemberStat(row: MemberRow): GroupMemberStat {
  return {
    userId: row.user_id,
    nickname: row.nickname,
    role: row.role,
    startChapters: row.start_chapters,
    chaptersTotal: row.chapters_total,
    chaptersMonth: row.chapters_month,
    streak: row.streak,
    // 옛 서버가 안 주면 모른다는 뜻이다 — 읽은 것으로 꾸미지 않는다
    readToday: row.read_today === true,
    // 옛 서버가 안 주면 빈 값 - 모르는 값으로 '새로 왔다'고 말하지 않는다
    joinedAt: row.joined_at ?? '',
  };
}

function toChallengeSummary(row: ChallengeRow): ChallengeSummary {
  return {
    id: row.id,
    title: row.title,
    preset: row.preset,
    targetChapters: row.target_chapters,
    days: row.days,
    startedOn: row.started_on,
    memberCount: row.member_count,
    joined: row.joined,
    startChapters: row.start_chapters,
  };
}

export function createSupabaseRemote(): RemoteApi &
  RemoteAccountApi &
  RemoteDeviceApi &
  RemotePremiumApi &
  RemoteCommunityApi &
  RemoteSettingsApi {
  return {
    /**
     * 내 요약을 올린다(FR-69). 본인 행만 쓸 수 있으므로(RLS) 대상을 따로 넘기지
     * 않는다 — user_id는 토큰에서 온다.
     */
    async pushReadingStat(stat: ReadingStat): Promise<void> {
      const user = (await client().auth.getUser()).data.user;
      if (user === null) throw new Error('not authenticated');
      const { error } = await client()
        .from('brt_reading_stat')
        .upsert(
          {
            user_id: user.id,
            chapters_total: stat.chaptersTotal,
            chapters_month: stat.chaptersMonth,
            month: stat.month,
            streak: stat.streak,
            last_read_on: stat.lastReadOn === '' ? null : stat.lastReadOn,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        );
      if (error) throw new Error(`pushReadingStat failed: ${error.message}`);
    },

    async myGroups(): Promise<GroupSummary[]> {
      const { data, error } = await client().rpc('brt_my_groups');
      if (error) throw new Error(`myGroups failed: ${error.message}`);
      return ((data ?? []) as GroupRow[]).map(toGroupSummary);
    },

    async groupMembers(groupId: string): Promise<GroupMemberStat[]> {
      const { data, error } = await client().rpc('brt_group_members', { p_group: groupId });
      if (error) throw new Error(`groupMembers failed: ${error.message}`);
      return ((data ?? []) as MemberRow[]).map(toMemberStat);
    },

    async createGroup(input: CreateGroupInput): Promise<string> {
      const { data, error } = await client().rpc('brt_create_group', {
        p_name: input.name,
        p_nickname: input.nickname,
        p_goal_kind: input.goalKind,
        p_goal_chapters: input.goalChapters,
        p_goal_days: input.goalDays,
        p_show_ranking: input.showRanking,
      });
      if (error) throw new Error(`createGroup failed: ${error.message}`);
      if (typeof data !== 'string') throw new Error('createGroup failed: no group id');
      return data;
    },

    async joinGroup(code: string, nickname: string): Promise<string> {
      const { data, error } = await client().rpc('brt_join_group', {
        p_code: code,
        p_nickname: nickname,
      });
      if (error) throw new Error(`joinGroup failed: ${error.message}`);
      if (typeof data !== 'string') throw new Error('joinGroup failed: no group id');
      return data;
    },

    async leaveGroup(groupId: string): Promise<void> {
      const { error } = await client().rpc('brt_leave_group', { p_group: groupId });
      if (error) throw new Error(`leaveGroup failed: ${error.message}`);
    },

    async groupChallenges(groupId: string): Promise<ChallengeSummary[]> {
      const { data, error } = await client().rpc('brt_group_challenges', { p_group: groupId });
      if (error) throw new Error(`groupChallenges failed: ${error.message}`);
      return ((data ?? []) as ChallengeRow[]).map(toChallengeSummary);
    },

    async createChallenge(input: CreateChallengeInput): Promise<string> {
      const { data, error } = await client().rpc('brt_create_challenge', {
        p_group: input.groupId,
        p_title: input.title,
        p_preset: input.preset,
        p_target_chapters: input.targetChapters,
        p_days: input.days,
      });
      if (error) throw new Error(`createChallenge failed: ${error.message}`);
      if (typeof data !== 'string') throw new Error('createChallenge failed: no challenge id');
      return data;
    },

    async joinChallenge(challengeId: string): Promise<void> {
      const { error } = await client().rpc('brt_join_challenge', { p_challenge: challengeId });
      if (error) throw new Error(`joinChallenge failed: ${error.message}`);
    },

    /**
     * 결제 없이 준 프리미엄(supabase/migrations/0007_premium_grant.sql).
     * 본인 행만 보이므로(RLS) 대상을 따로 거르지 않는다. 행이 없으면 부여가 없는 것이다.
     */
    // ── 기도제목 (FR-33) ──

    async groupPosts(groupId: string, includeArchived = false): Promise<PostSummary[]> {
      const { data, error } = await client().rpc('brt_group_posts', {
        p_group: groupId,
        p_include_archived: includeArchived,
      });
      if (error) throw new Error(`groupPosts failed: ${error.message}`);
      return ((data ?? []) as PostRow[]).map(toPostSummary);
    },

    async createPost(groupId: string, body: string, expiresOn: string | null): Promise<string> {
      const { data, error } = await client().rpc('brt_create_post', {
        p_group: groupId,
        p_body: body,
        p_expires_on: expiresOn,
      });
      if (error) throw new Error(`createPost failed: ${error.message}`);
      if (typeof data !== 'string') throw new Error('createPost failed: no post id');
      return data;
    },

    async shareQt(groupId: string, fields: SharedQtFields, qtOn: string): Promise<string> {
      const { data, error } = await client().rpc('brt_share_qt', {
        p_group: groupId,
        p_body: fields.body,
        p_verse_ref: fields.verseRef,
        p_title: fields.title,
        p_summary: fields.summary,
        p_question: fields.question,
        p_application: fields.application,
        p_prayer: fields.prayer,
        p_qt_on: qtOn,
      });
      if (error) throw new Error(`shareQt failed: ${error.message}`);
      if (typeof data !== 'string') throw new Error('shareQt failed: no post id');
      return data;
    },

    async groupQt(groupId: string): Promise<SharedQt[]> {
      const { data, error } = await client().rpc('brt_group_qt', { p_group: groupId });
      if (error) throw new Error(`groupQt failed: ${error.message}`);
      return ((data ?? []) as SharedQtRow[]).map(toSharedQt);
    },

    /** 돌려주는 값은 서버가 다시 센 중보 수다 — 화면의 낙관적 숫자를 여기로 맞춘다 */
    async pray(postId: string, on: boolean): Promise<number> {
      const { data, error } = await client().rpc('brt_pray', { p_post: postId, p_on: on });
      if (error) throw new Error(`pray failed: ${error.message}`);
      return typeof data === 'number' ? data : 0;
    },

    async answerPost(postId: string, answered: boolean): Promise<void> {
      const { error } = await client().rpc('brt_answer_post', {
        p_post: postId,
        p_answered: answered,
      });
      if (error) throw new Error(`answerPost failed: ${error.message}`);
    },

    async deletePost(postId: string): Promise<void> {
      const { error } = await client().rpc('brt_delete_post', { p_post: postId });
      if (error) throw new Error(`deletePost failed: ${error.message}`);
    },

    async reportContent(draft: ReportDraft): Promise<void> {
      // 다듬기는 도메인에서 이미 했다. 서버도 같은 길이로 한 번 더 막는다(0020)
      const { error } = await client().rpc('brt_report_create', {
        p_target: draft.target,
        p_target_id: draft.targetId,
        p_reason: draft.reason,
        p_note: draft.note,
      });
      if (error) throw new Error(`reportContent failed: ${error.message}`);
    },

    async setBlock(userId: string, on: boolean): Promise<void> {
      const { error } = await client().rpc('brt_block_set', { p_user: userId, p_on: on });
      if (error) throw new Error(`setBlock failed: ${error.message}`);
    },

    async withdrawReport(target: ReportTarget, targetId: string): Promise<void> {
      const { error } = await client().rpc('brt_report_withdraw', {
        p_target: target,
        p_target_id: targetId,
      });
      if (error) throw new Error(`withdrawReport failed: ${error.message}`);
    },

    async myReports(): Promise<ReportedItem[]> {
      const { data, error } = await client().rpc('brt_my_reports');
      if (error) throw new Error(`myReports failed: ${error.message}`);
      const rows = (data ?? []) as ReportRow[];
      return rows.map((row) => ({
        target: row.target as ReportTarget,
        targetId: row.target_id,
        reason: row.reason,
        note: row.note ?? '',
        snapshot: row.snapshot ?? '',
        authorNickname: row.author_nickname ?? null,
        reportedAt: row.created_at,
      }));
    },

    async acceptTerms(version: string): Promise<void> {
      const { error } = await client().rpc('brt_terms_accept_set', { p_version: version });
      if (error) throw new Error(`acceptTerms failed: ${error.message}`);
    },

    async termsState(): Promise<TermsState> {
      const { data, error } = await client().rpc('brt_terms_accepted');
      if (error) throw new Error(`termsState failed: ${error.message}`);
      const rows = (data ?? []) as TermsRow[];
      // 동의한 적이 없으면 빈 줄이 온다. 그것을 "동의 필요"로 읽는다
      const row = rows[0];
      if (row === undefined) return TERMS_UNKNOWN;
      return { version: row.version, acceptedAt: row.accepted_at };
    },

    async myBlocks(): Promise<BlockedPerson[]> {
      const { data, error } = await client().rpc('brt_my_blocks');
      if (error) throw new Error(`myBlocks failed: ${error.message}`);
      const rows = (data ?? []) as BlockRow[];
      return rows.map((row) => ({
        userId: row.blocked_id,
        nickname: row.nickname ?? null,
        blockedAt: row.created_at,
      }));
    },

    async premiumGrant(): Promise<PremiumGrant | null> {
      // 로그인하지 않았으면 묻지 않는다. anon에게는 이 표를 읽을 권한이 아예 없어서
      // (0007_premium_grant.sql) 호출하면 permission denied가 돌아온다 - 뜻은 "부여가
      // 없다"와 같은데 오류로 올라와, 앱을 켤 때마다 경고가 찍히고 진짜 문제를 가린다
      const { data: session } = await client().auth.getSession();
      if (session.session === null) return null;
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

    async pushQtEntries(rows: RemoteQtEntry[]): Promise<void> {
      await pushRows('brt_qt', 'user_id,qt_on', rows.map(toQtEntryRow), 'pushQtEntries');
    },

    async pullQtEntries(userId, since): Promise<RemotePullPage<RemoteQtEntry>> {
      return pullRows<QtEntryRow, RemoteQtEntry>(
        'brt_qt',
        userId,
        since,
        (row) => ({
          userId: row.user_id,
          qtOn: row.qt_on,
          verseRef: row.verse_ref,
          // 0018 전에 올라간 행은 네 칸이, 0019 전에 올라간 행은 질문이 null이다 — 빈 값으로 읽는다
          title: row.title ?? '',
          summary: row.summary ?? '',
          question: row.question ?? '',
          body: row.body,
          application: row.application ?? '',
          prayer: row.prayer ?? '',
          sharedGroupId: row.shared_group_id ?? '',
          deleted: row.deleted,
          updatedAt: row.updated_at,
        }),
        'pullQtEntries',
      );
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

    /**
     * 이 계정의 설정 한 행. 없으면 null — 아직 어느 기기도 올린 적이 없다는 뜻이다.
     * maybeSingle은 행이 없을 때 오류 대신 null을 준다 (single은 던진다).
     */
    async pullUserSettings(userId: string): Promise<RemoteUserSettings | null> {
      const { data, error } = await client()
        .from('brt_user_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle<UserSettingsRow>();
      if (error) throw new Error(`pullUserSettings failed: ${error.message}`);
      if (!data) return null;
      return {
        userId: data.user_id,
        // 서버가 jsonb에 무엇을 담아 두었든 객체가 아니면 빈 설정으로 본다
        settings:
          typeof data.settings === 'object' &&
          data.settings !== null &&
          !Array.isArray(data.settings)
            ? data.settings
            : {},
        updatedAt: data.updated_at,
      };
    },

    async pushUserSettings(row: RemoteUserSettings): Promise<void> {
      await pushRows(
        'brt_user_settings',
        'user_id',
        [{ user_id: row.userId, settings: row.settings, updated_at: row.updatedAt }],
        'pushUserSettings',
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
