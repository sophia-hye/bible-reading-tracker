// 함께 읽는 그룹 상태 (FR-69·70·71).
//
// 읽음 기록과 달리 그룹 데이터는 **기기에 미러하지 않는다**. 그룹은 남들과 함께
// 보는 숫자여서 어제의 값을 오프라인에 보여 주는 것이 도움이 되지 않고, 오히려
// "어제의 등수"를 오늘의 것처럼 보여 주게 된다. 그래서 화면에 들어올 때 서버에
// 묻고, 못 물으면 못 물었다고 말한다.
//
// 오류는 i18n 열쇠로 들고 있는다 — 화면이 지금 말로 옮겨 보여 준다.

import { create } from 'zustand';
import { communityErrorKey } from '../../src/domain/communityError';
import type { BlockedPerson, ReportedItem } from '../../src/services/remote';
import { TERMS_VERSION, type TermsState } from '../../src/domain/terms';
import type { GroupMemberStat } from '../../src/domain/groupProgress';
import type {
  ChallengeSummary,
  CreateChallengeInput,
  CreateGroupInput,
  GroupSummary,
} from '../../src/domain/group';
import { blockedKey, withBlocks } from '../../src/domain/block';
import { normalizeReport, type ReportDraft, type ReportTarget } from '../../src/domain/report';
import {
  expiresOn as computeExpiry,
  type PostSummary,
  type PrayerLife,
} from '../../src/domain/post';
import { buildReadingStat } from '../../src/domain/readingStat';
import type { SharedQtFields } from '../../src/services/remote';
import type { SharedQt } from '../../src/domain/sharedQt';
import { currentStreak } from '../../src/domain/streak';
import { createSupabaseRemote } from '../remote/supabaseRemote';
import { isSupabaseConfigured } from '../supabase';
import { GUEST, useReadingStore } from './readingStore';

const remote = isSupabaseConfigured ? createSupabaseRemote() : null;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/** 로그아웃·계정 전환으로 버려야 하는 응답을 가려내는 표식 */
let generation = 0;

interface CommunityStore {
  /** 한 번이라도 불러왔다 */
  ready: boolean;
  loading: boolean;
  /** 만들기·참여·떠나기가 진행 중 */
  busy: boolean;
  /** 사용자에게 보여 줄 마지막 오류 (i18n 열쇠) */
  error: string | null;
  groups: GroupSummary[];
  /** 지금 보고 있는 그룹 */
  activeId: string | null;
  members: Record<string, GroupMemberStat[]>;
  challenges: Record<string, ChallengeSummary[]>;
  /** 그룹별 기도제목. 만료된 글은 서버가 빼고 준다 (FR-33) */
  posts: Record<string, PostSummary[]>;
  /**
   * 신고해서 감춘 글·사람 열쇠 ('post:<id>' | 'user:<id>').
   *
   * 기기 안에만 있고 서버로 가지 않는다 - 차단이 아니라 "내 눈앞에서 치우기"다.
   * 앱을 다시 켜면 비워진다. 차단(Apple 1.2)은 따로 만들어야 한다.
   */
  hidden: ReadonlySet<string>;
  /** 내가 차단한 사람들. 아직 받아 오지 않았으면 null */
  blocks: readonly BlockedPerson[] | null;
  /** 내가 신고한 것들. 아직 받아 오지 않았으면 null */
  reports: readonly ReportedItem[] | null;
  /** 약관 동의 상태. 아직 물어보지 않았으면 null */
  terms: TermsState | null;
  /** 그룹에 올라온 QT. 그룹 고를 때 함께 읽지 않는다 - 그 화면에 들어갈 때 읽는다 */
  qt: Record<string, SharedQt[]>;
  /** 내 요약을 올리고 그룹들을 다시 읽는다 */
  load: () => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  /** 만든 그룹의 id. 실패하면 null */
  createGroup: (input: CreateGroupInput) => Promise<string | null>;
  /** 들어간 그룹의 id. 실패하면 null */
  joinGroup: (code: string, nickname: string) => Promise<string | null>;
  leaveGroup: (groupId: string) => Promise<boolean>;
  createChallenge: (input: CreateChallengeInput) => Promise<boolean>;
  joinChallenge: (challengeId: string, groupId: string) => Promise<boolean>;
  /** 기도제목을 올린다. 만료일은 기간 선택에서 계산한다 */
  createPost: (
    groupId: string,
    body: string,
    life: PrayerLife,
    customDays?: number,
  ) => Promise<boolean>;
  /**
   * QT를 그룹에 나눈다. 성공하면 true.
   *
   * 글 자체는 로컬 qt_entry에 남고 사본만 그룹으로 간다 — 그룹을 나가도 내 묵상은
   * 내게 남는다는 뜻이다 (src/domain/qt.ts).
   *
   * 나누려면 묵상이 적혀 있어야 한다. 혼자 쓸 때는 제목만 적어 두어도 남지만, 그룹에
   * 올리는 글은 읽을 거리가 있어야 한다 — 서버의 brt_post도 빈 본문을 받지 않는다.
   */
  shareQt: (groupId: string, fields: SharedQtFields, qtOn: string) => Promise<boolean>;
  /** 그룹에 올라온 QT를 다시 읽는다. 실패하면 error만 남기고 목록은 그대로 둔다 */
  loadGroupQt: (groupId: string) => Promise<void>;
  /** 중보를 켜고 끈다 — 숫자는 바로 움직이고 서버 답으로 맞춘다 */
  pray: (groupId: string, postId: string, on: boolean) => Promise<boolean>;
  answerPost: (groupId: string, postId: string, answered: boolean) => Promise<boolean>;
  deletePost: (groupId: string, postId: string) => Promise<boolean>;
  /** 신고를 넣는다 (FR-38). 넣고 나면 그 글은 이 기기에서 감춘다 */
  report: (draft: ReportDraft) => Promise<boolean>;
  /** 차단하거나 푼다 (FR-38). 차단은 양쪽을 끊고 거르는 일은 서버가 한다 */
  setBlock: (userId: string, on: boolean) => Promise<boolean>;
  /** 차단 목록을 받아 온다 - 차단 목록 화면에서 쓴다 */
  loadBlocks: () => Promise<void>;
  /** 신고를 거둔다 (FR-38). 거두면 그 글이 다시 보인다 */
  withdrawReport: (target: ReportTarget, targetId: string) => Promise<boolean>;
  /** 내가 신고한 것들을 받아 온다 - 신고한 글 화면에서 쓴다 */
  loadReports: () => Promise<void>;
  /** 약관에 동의한다 (FR-38). 동의해야 글을 올릴 수 있다 */
  acceptTerms: () => Promise<boolean>;
  /** 어느 판에 동의했는지 받아 온다. 로그인 뒤와 글 쓰기 전에 부른다 */
  loadTerms: () => Promise<void>;
  clearError: () => void;
  /** 로그아웃·계정 전환 때 비운다 — 남의 그룹이 화면에 남아 있으면 안 된다 */
  reset: () => void;
}

function signedIn(): boolean {
  return remote !== null && useReadingStore.getState().userId !== GUEST;
}

/** 지금 기기가 아는 내 숫자 — 남이 보는 것은 이 넷뿐이다 */
function myStat() {
  const { dayCounts, readDates } = useReadingStore.getState();
  const today = todayISO();
  return buildReadingStat(dayCounts, currentStreak(readDates, today), today);
}

/** 목록에서 글 하나만 바꾼 새 목록. 원본은 건드리지 않는다 */
function patchPost(
  posts: readonly PostSummary[],
  postId: string,
  change: (post: PostSummary) => PostSummary,
): PostSummary[] {
  return posts.map((post) => (post.id === postId ? change(post) : post));
}

function failed(error: unknown): string {
  return communityErrorKey(error instanceof Error ? error.message : String(error));
}

export const useCommunityStore = create<CommunityStore>((set, get) => ({
  ready: false,
  loading: false,
  busy: false,
  error: null,
  groups: [],
  activeId: null,
  members: {},
  challenges: {},
  posts: {},
  hidden: new Set<string>(),
  blocks: null,
  reports: null,
  terms: null,
  qt: {},

  async load(): Promise<void> {
    if (remote === null || !signedIn()) {
      set({ ready: true, groups: [], activeId: null });
      return;
    }
    const mine = generation;
    set({ loading: true });
    try {
      // 요약 먼저 — 올리기 전에 그룹을 읽으면 내 줄만 어제 숫자로 남는다.
      // 올리지 못해도 그룹은 보여 준다(숫자가 조금 늦을 뿐 화면이 비는 것보다 낫다).
      try {
        await remote.pushReadingStat(myStat());
      } catch (error) {
        console.warn('요약 올리기 실패:', error);
      }

      const groups = await remote.myGroups();
      if (generation !== mine) return;

      const previous = get().activeId;
      const activeId =
        previous !== null && groups.some((g) => g.id === previous)
          ? previous
          : (groups[0]?.id ?? null);
      set({ groups, activeId, error: null });
      if (activeId !== null) await get().selectGroup(activeId);
    } catch (error) {
      if (generation === mine) set({ error: failed(error) });
    } finally {
      if (generation === mine) set({ loading: false, ready: true });
    }
  },

  async selectGroup(groupId: string): Promise<void> {
    if (remote === null) return;
    const mine = generation;
    set({ activeId: groupId });
    try {
      const [members, challenges, posts] = await Promise.all([
        remote.groupMembers(groupId),
        remote.groupChallenges(groupId),
        remote.groupPosts(groupId),
      ]);
      if (generation !== mine) return;
      set({
        members: { ...get().members, [groupId]: members },
        challenges: { ...get().challenges, [groupId]: challenges },
        posts: { ...get().posts, [groupId]: posts },
        error: null,
      });
    } catch (error) {
      if (generation === mine) set({ error: failed(error) });
    }
  },

  async createGroup(input: CreateGroupInput): Promise<string | null> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return null;
    }
    set({ busy: true, error: null });
    try {
      // 기준선은 서버가 내 요약에서 읽는다 — 만들기 전에 올려 두어야 오늘까지 읽은
      // 장이 그룹 첫날의 달성으로 둔갑하지 않는다
      await remote.pushReadingStat(myStat());
      const id = await remote.createGroup(input);
      await get().load();
      await get().selectGroup(id);
      return id;
    } catch (error) {
      set({ error: failed(error) });
      return null;
    } finally {
      set({ busy: false });
    }
  },

  async joinGroup(code: string, nickname: string): Promise<string | null> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return null;
    }
    set({ busy: true, error: null });
    try {
      await remote.pushReadingStat(myStat());
      const id = await remote.joinGroup(code, nickname);
      await get().load();
      await get().selectGroup(id);
      return id;
    } catch (error) {
      set({ error: failed(error) });
      return null;
    } finally {
      set({ busy: false });
    }
  },

  async leaveGroup(groupId: string): Promise<boolean> {
    if (remote === null) return false;
    set({ busy: true, error: null });
    try {
      await remote.leaveGroup(groupId);
      const members = { ...get().members };
      const challenges = { ...get().challenges };
      delete members[groupId];
      delete challenges[groupId];
      set({ members, challenges, activeId: null });
      await get().load();
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async createChallenge(input: CreateChallengeInput): Promise<boolean> {
    if (remote === null) return false;
    set({ busy: true, error: null });
    try {
      await remote.pushReadingStat(myStat());
      await remote.createChallenge(input);
      await get().selectGroup(input.groupId);
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async joinChallenge(challengeId: string, groupId: string): Promise<boolean> {
    if (remote === null) return false;
    set({ busy: true, error: null });
    try {
      await remote.pushReadingStat(myStat());
      await remote.joinChallenge(challengeId);
      await get().selectGroup(groupId);
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async createPost(
    groupId: string,
    body: string,
    life: PrayerLife,
    customDays?: number,
  ): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    const text = body.trim();
    if (text === '') {
      set({ error: 'comm.errEmptyBody' });
      return false;
    }

    set({ busy: true, error: null });
    try {
      const expires = computeExpiry({ life, createdOn: todayISO(), customDays });
      await remote.createPost(groupId, text, expires);
      // 올린 글이 목록 어디에 들어갈지는 서버가 정한다 — 다시 읽는다
      const posts = await remote.groupPosts(groupId);
      set({ posts: { ...get().posts, [groupId]: posts } });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async shareQt(groupId: string, fields: SharedQtFields, qtOn: string): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    const body = fields.body.trim();
    if (body === '') {
      set({ error: 'qt.shareNeedsBody' });
      return false;
    }

    set({ busy: true, error: null });
    try {
      await remote.shareQt(groupId, { ...fields, body }, qtOn);
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async loadGroupQt(groupId: string): Promise<void> {
    if (remote === null || !signedIn()) return;
    const mine = generation;
    set({ loading: true });
    try {
      const rows = await remote.groupQt(groupId);
      // 읽는 동안 계정이 바뀌었으면 버린다 - 남의 그룹 글을 화면에 남기지 않는다
      if (generation !== mine) return;
      set({ qt: { ...get().qt, [groupId]: rows }, error: null });
    } catch (error) {
      if (generation === mine) set({ error: failed(error) });
    } finally {
      if (generation === mine) set({ loading: false });
    }
  },

  async pray(groupId: string, postId: string, on: boolean): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }

    const before = get().posts[groupId] ?? [];
    // 누른 티는 바로 난다. 서버를 기다리면 눌렀는지 모르겠어서 또 누르게 된다
    set({
      posts: {
        ...get().posts,
        [groupId]: patchPost(before, postId, (post) => ({
          ...post,
          iPrayed: on,
          // 이미 센 상태면 더 올리지 않는다 — 두 번 눌러도 하나다
          prayCount: post.iPrayed === on ? post.prayCount : post.prayCount + (on ? 1 : -1),
        })),
      },
    });

    try {
      const count = await remote.pray(postId, on);
      // 서버가 다시 센 수로 맞춘다. 그새 남이 눌렀으면 그것까지 반영된다
      set({
        posts: {
          ...get().posts,
          [groupId]: patchPost(get().posts[groupId] ?? [], postId, (post) => ({
            ...post,
            prayCount: count,
          })),
        },
      });
      return true;
    } catch (error) {
      // 되돌린다 — 누른 것처럼 보이는데 안 눌린 상태로 두지 않는다
      set({ posts: { ...get().posts, [groupId]: [...before] }, error: failed(error) });
      return false;
    }
  },

  async answerPost(groupId: string, postId: string, answered: boolean): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    const before = get().posts[groupId] ?? [];
    try {
      await remote.answerPost(postId, answered);
      set({
        posts: {
          ...get().posts,
          [groupId]: patchPost(before, postId, (post) => ({
            ...post,
            answeredOn: answered ? todayISO() : null,
          })),
        },
      });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    }
  },

  async deletePost(groupId: string, postId: string): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    set({ busy: true, error: null });
    try {
      await remote.deletePost(postId);
      const rest = (get().posts[groupId] ?? []).filter((post) => post.id !== postId);
      set({ posts: { ...get().posts, [groupId]: rest } });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async report(draft: ReportDraft): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    set({ busy: true, error: null });
    try {
      const clean = normalizeReport(draft);
      await remote.reportContent(clean);
      // 신고한 사람 눈앞에서는 바로 치운다. 운영자가 볼 때까지 그 글을 계속 봐야 한다면
      // 신고한 보람이 없다. 서버에서 지우는 것이 아니라 - 남에게는 그대로 있다
      const key = clean.target === 'user' ? `user:${clean.authorId}` : `post:${clean.targetId}`;
      set({ hidden: new Set([...get().hidden, key]) });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async setBlock(userId: string, on: boolean): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    set({ busy: true, error: null });
    try {
      await remote.setBlock(userId, on);
      // 화면이 곧바로 반응하게 거울을 맞춘다. 서버도 거르지만 목록을 다시 받아 올
      // 때까지 그 사람 글이 남아 있으면 안 된다
      const key = blockedKey(userId);
      const next = new Set(get().hidden);
      if (on) next.add(key);
      else next.delete(key);
      const list = get().blocks;
      set({
        hidden: next,
        blocks:
          list === null ? null : on ? list : list.filter((person) => person.userId !== userId),
      });
      // 차단을 걸면 목록을 다시 받는다 - 닉네임은 서버가 안다
      if (on && list !== null) void get().loadBlocks();
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async loadBlocks(): Promise<void> {
    if (remote === null || !signedIn()) {
      set({ blocks: [] });
      return;
    }
    set({ loading: true, error: null });
    try {
      const rows = await remote.myBlocks();
      set({
        blocks: rows,
        hidden: withBlocks(
          get().hidden,
          rows.map((r) => r.userId),
        ),
      });
    } catch (error) {
      set({ error: failed(error) });
    } finally {
      set({ loading: false });
    }
  },

  async withdrawReport(target: ReportTarget, targetId: string): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    set({ busy: true, error: null });
    try {
      await remote.withdrawReport(target, targetId);
      const next = new Set(get().hidden);
      next.delete(`post:${targetId}`);
      const list = get().reports;
      set({
        hidden: next,
        reports:
          list === null
            ? null
            : list.filter((item) => !(item.target === target && item.targetId === targetId)),
      });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async loadReports(): Promise<void> {
    if (remote === null || !signedIn()) {
      set({ reports: [] });
      return;
    }
    set({ loading: true, error: null });
    try {
      set({ reports: await remote.myReports() });
    } catch (error) {
      set({ error: failed(error) });
    } finally {
      set({ loading: false });
    }
  },

  async acceptTerms(): Promise<boolean> {
    if (remote === null || !signedIn()) {
      set({ error: 'comm.errSignedOut' });
      return false;
    }
    set({ busy: true, error: null });
    try {
      await remote.acceptTerms(TERMS_VERSION);
      set({ terms: { version: TERMS_VERSION, acceptedAt: new Date().toISOString() } });
      return true;
    } catch (error) {
      set({ error: failed(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async loadTerms(): Promise<void> {
    // 로그인하지 않았으면 물어볼 것이 없다. 글도 올릴 수 없다
    if (remote === null || !signedIn()) {
      set({ terms: null });
      return;
    }
    try {
      set({ terms: await remote.termsState() });
    } catch (error) {
      // 동의 상태를 모르면 null로 둔다. 모르는 동안 동의 화면을 띄우면
      // 이미 동의한 사람에게 켤 때마다 보여 주는 꼴이 된다 (needsTerms 참고)
      set({ terms: null, error: failed(error) });
    }
  },

  clearError(): void {
    set({ error: null });
  },

  reset(): void {
    generation += 1;
    set({
      ready: false,
      loading: false,
      busy: false,
      error: null,
      groups: [],
      activeId: null,
      members: {},
      challenges: {},
      posts: {},
    });
  },
}));

// 계정이 바뀌면 비운다 — 로그아웃한 화면에 남의 그룹이 남아 있으면 안 된다.
// readingStore가 이 파일을 모르게 두려고 여기서 지켜본다(서로 부르면 고리가 생긴다).
useReadingStore.subscribe((state, previous) => {
  if (state.userId !== previous.userId) useCommunityStore.getState().reset();
});
