// Shared reading state (Zustand) — one source of truth across all tabs.
// Wraps the tested core repo/domain. Supports guest('local') + Supabase auth/sync.

import { create } from 'zustand';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { BADGES, BadgeInput, DayCount, earnedBadges } from '../../src/domain/achievements';
import { countVerseHighlights, listChapterNotes } from '../../src/db/noteRepo';
import { chapterKey } from '../../src/domain/chapterKey';
import { completedPassesInRange, depthByChapter, mergeDepthMaps } from '../../src/domain/cycle';
import { cyclesInRange, rangeChapterKeys } from '../../src/domain/cycleDepth';
import { deviceVerdict } from '../../src/domain/deviceGuard';
import type { DeviceSlot } from '../../src/domain/deviceKind';
import { readKeysForCycle } from '../../src/domain/readKeys';
import { currentStreak } from '../../src/domain/streak';
import { BIBLE_VERSIONS, BibleVersion } from '../../src/types/bible';
import { claimLegacyVersion } from '../../src/db/schema';
import {
  clearVerseCache,
  countVerseReads,
  deleteUserData,
  getCycleState,
  getReadDayCounts,
  getReadingEntries,
  hasOtherUserReading,
  reassignUser,
  setChapterRead,
  setChapterUnitRead,
  upsertCycleState,
} from '../../src/db/readingRepo';
import { deleteAccount as runDeleteAccount } from '../../src/services/accountService';
import { sync as runSync } from '../../src/services/syncService';
import { ReadingLogEntry } from '../../src/types/bible';
import { goalBookOrders, type ReadingGoal } from '../../src/domain/goal';
import type { ReadingOrder } from '../../src/domain/readingOrder';
import {
  getUserEmail,
  getUserId,
  getUserPhone,
  sendPhoneOtp,
  signIn as authSignIn,
  signOut as authSignOut,
  signUp as authSignUp,
  verifyPhoneOtp,
} from '../auth';
import { normalizePhone } from '../../src/domain/phone';
import { getDriver } from '../db/database';
import { isBundledTranslation, toTranslation } from '../bibleText';
import { syncRemindersFromSettings, type ReminderSyncResult } from '../notifications';
import { deviceId, deviceKind } from '../device';
import { createSupabaseRemote } from '../remote/supabaseRemote';
import { mergeSettings, syncedPart, SYNCED_FIELDS } from '../settingsSync';
import type { RemoteSettingsApi } from '../../src/services/remote';
import { usePremiumStore } from './premiumStore';
import {
  AppSettings,
  CheckUnit,
  DEFAULT_SETTINGS,
  goalFromSettings,
  goalToSettings,
  adoptSettings,
  loadSettings,
  saveSettings,
  VERSE_CACHE_VERSION,
} from '../settings';
import { isSupabaseConfigured } from '../supabase';
import { todayISO } from '../today';
import { GUEST_USER } from '../../src/domain/userId';

/** 로그인하지 않은 사용자의 user_id. 화면에서도 "게스트인가"를 이 값으로 판정한다 */
export const GUEST = GUEST_USER;
const remote = isSupabaseConfigured ? createSupabaseRemote() : null;

/**
 * 동기화가 도는 동안 또 요청이 들어왔는가. 끝난 뒤 한 번만 더 돈다 (sync 참조).
 * 되풀이로 빠지지 않는 까닭: 한 번 더 도는 그 회차에는 올릴 것도 받을 것도 남지 않아
 * 아무도 다시 요청하지 않는다.
 */
let syncAgain = false;
/** 돌고 있는 동기화. 겹쳐 부른 쪽이 결과를 함께 기다릴 수 있게 들고 있는다 */
let syncInFlight: Promise<boolean> | null = null;
const now = () => new Date().toISOString();

/** 이 설정이 바뀌면 OS 알림 스케줄을 다시 예약해야 한다 */
const REMINDER_KEYS: (keyof AppSettings)[] = [
  'reminderOn',
  'reminderTime',
  'reminderDays',
  'locale',
];

interface ReadingStore {
  ready: boolean;
  userId: string;
  email: string | null;
  /** 전화번호로 만든 계정의 번호 (E.164). 이메일 계정·게스트는 null */
  phone: string | null;
  syncing: boolean;
  /** 지금 읽고 있는 역본 — 읽음 기록은 역본별이므로 아래 파생 상태는 모두 이 역본 것이다 */
  version: BibleVersion;
  cycle: number;
  completed: number;
  /** 현재 역본의 읽기 기록 (진행률·추천의 입력) */
  entries: ReadingLogEntry[];
  readKeys: Set<string>;
  depth: Map<string, number>;
  maxDepth: number;
  readDates: string[];
  /**
   * 이 기기에 다른 계정의 읽은 기록이 있다. 로그아웃해 게스트로 돌아오면 트래커가 텅 비는데,
   * 그 기록은 계정 아래 그대로 있다 — 화면이 그 사실을 말해 주는 근거다
   */
  otherAccountData: boolean;
  /** 날짜별로 지나간 장 수 — 그룹에 올릴 요약이 여기서 나온다(FR-69) */
  dayCounts: DayCount[];
  settings: AppSettings;
  /** 마지막 알림 동기화 결과 (권한·예약 수) — 화면이 실제 상태를 표시하는 근거 */
  reminderSync: ReminderSyncResult | null;
  justCompleted: boolean;
  badges: Set<string>;
  newBadge: string | null;
  /** 같은 종류의 다른 기기가 로그인해 이 기기가 물러났다 — 화면이 한 번 알리고 끈다 (FR-56) */
  deviceKicked: DeviceSlot | null;
  /** 방금 새 회차가 열렸으면 그 회차 번호. 점이 비워진 까닭을 알리고 지운다 (FR-59) */
  newPass: number | null;
  init: () => Promise<void>;
  clearCompleted: () => void;
  clearBadge: () => void;
  clearDeviceKicked: () => void;
  clearNewPass: () => void;
  /**
   * 설정 저장. 계정을 따라다니는 값이 바뀌면 곧바로 서버에 올린다 — 목표를 바꾼 사람이
   * 동기화 버튼을 따로 눌러야 다른 기기에 닿는다면, 누르지 않은 사람에게는 기능이 없는
   * 것과 같다. 버튼은 그대로 둔다(올라가지 못한 변경을 손으로 밀어 넣는 길).
   *
   * `askPermission`을 false로 주면 알림 권한 팝업을 띄우지 않고, `autoSync`를 false로
   * 주면 올리지 않는다 — 둘 다 동기화가 **서버에서 받은** 설정을 내려 적을 때 쓴다.
   * 사람이 그 화면에서 알림을 켠 것이 아니므로 팝업이 뜨면 영문을 알 수 없고,
   * 방금 받은 값을 그대로 되돌려 보내는 왕복도 할 일이 없다.
   */
  updateSettings: (
    patch: Partial<AppSettings>,
    options?: { askPermission?: boolean; autoSync?: boolean },
  ) => Promise<void>;
  /**
   * 통독 목표(범위·기간) 저장. 읽기 순서와 역본을 함께 넘기면 한 번의 쓰기로 묶는다 —
   * 목표만 저장되고 순서가 빠지면 "저장 실패"를 알리면서 절반은 저장된 상태가 된다.
   */
  setGoal: (
    goal: ReadingGoal,
    reading?: { order: ReadingOrder; customOrder: number[]; translation?: string },
  ) => Promise<void>;
  /** 읽음 체크 단위 전환 */
  setCheckUnit: (unit: CheckUnit) => Promise<void>;
  /** 현재 설정으로 OS 알림 스케줄을 재예약. requestPermission=true면 권한 팝업 허용 */
  syncReminders: (options?: { requestPermission?: boolean }) => Promise<ReminderSyncResult>;
  setMission: (target: number | null) => Promise<void>;
  /** 절을 다 안 읽었는데 체크된 장을 안읽음으로 되돌림. 되돌린 장 수 반환 */
  reconcileChapters: () => number;
  isRead: (bookOrder: number, chapter: number) => boolean;
  depthOf: (bookOrder: number, chapter: number) => number;
  toggle: (bookOrder: number, chapter: number) => void;
  /**
   * 장 단위 체크 — 장과 그 장의 절을 함께 맞춘다.
   * `defer`는 드래그 중 호출용: 쓰기와 점 채움만 하고 집계·동기화는 미룬다.
   */
  setChapterUnit: (bookOrder: number, chapter: number, read: boolean, defer?: boolean) => void;
  /** 미뤄 둔 뒷처리(회차 승급·배지·스트릭·동기화)를 한 번에 — 드래그가 끝날 때 호출 */
  flushChapterWrites: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  /**
   * 인증번호(SMS)를 보낸다. 모아 둔 E.164 번호를 돌려주므로 화면이 그 값으로 확인을 건다 —
   * 사용자가 입력창을 고쳐도 보낸 번호와 확인할 번호가 어긋나지 않는다.
   *
   * allowSignUp=false면 없는 번호로는 들어갈 수 없다 (로그인 길).
   */
  requestPhoneCode: (phone: string, allowSignUp: boolean) => Promise<string>;
  /** 인증번호 확인 → 게스트 기록을 계정으로 이관하고 동기화 */
  confirmPhoneCode: (phone: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * 계정과 그 기록을 지운다 (Apple 5.1.1(v), 개인정보처리방침 §6). 되돌릴 수 없다.
   *
   * 서버가 거절하면 아무것도 지우지 않고 오류를 올린다 — 화면이 그 오류를 보여 준다
   * (순서의 근거: src/services/accountService.ts).
   */
  deleteAccount: () => Promise<void>;
  /**
   * 쌓인 변경을 올린다. **올렸는지 돌려준다** — 오프라인 오류는 삼키지만(로컬 우선),
   * 삼킨 것을 성공으로 말하지는 않는다. 로그아웃 직전처럼 올렸는지가 중요한 자리가 있다.
   */
  sync: () => Promise<boolean>;
}

function maxOf(depth: Map<string, number>): number {
  let m = 0;
  for (const v of depth.values()) if (v > m) m = v;
  return m;
}

/**
 * 현재 상태로부터 획득 배지 집합 계산.
 *
 * 완독 판정은 **역본·회차를 가로지른** 읽음(everRead)으로 본다 — 개역한글로 반, WEB으로 반을
 * 읽었어도 그 책은 읽은 것이고, 2독을 시작했다고 1독 때 받은 배지를 거둬들이지 않는다.
 */
function computeBadges(input: {
  everRead: Set<string>;
  completed: number;
  streak: number;
  days: DayCount[];
  noteCount: number;
  highlightCount: number;
}): Set<string> {
  const completedBooks = new Set<number>();
  for (const b of BIBLE_BOOKS) {
    let count = 0;
    for (let ch = 1; ch <= b.chapterCount; ch++) {
      if (input.everRead.has(chapterKey(b.order, ch))) count += 1;
    }
    if (count === b.chapterCount) completedBooks.add(b.order);
  }
  const badgeInput: BadgeInput = {
    readCount: input.everRead.size,
    streak: input.streak,
    completedBooks,
    completedCycles: input.completed,
    days: input.days,
    noteCount: input.noteCount,
    highlightCount: input.highlightCount,
  };
  return earnedBadges(badgeInput);
}

/**
 * 특정 사용자·역본의 로컬 데이터를 읽어 파생 상태 계산.
 *
 * 진행률·추천·점 채움은 고른 역본 것만 본다(개역한글을 읽은 것과 WEB을 읽은 것은 다른 읽음이다).
 * 반면 연속 기록과 완독 횟수·누적 깊이는 역본을 가리지 않는다 — 무엇으로 읽었든 성경을 읽은 것이고,
 * 역본을 바꿨다고 지난 N독이 사라지지는 않는다.
 */
function loadFor(userId: string, version: BibleVersion) {
  const driver = getDriver();
  // 역본을 키로 담는다 — 배열 인덱스를 맞추는 방식은 역본이 하나 늘면 조용히 어긋난다
  const byVersion = new Map<BibleVersion, { entries: ReadingLogEntry[]; cycle: number }>(
    BIBLE_VERSIONS.map((v) => [
      v,
      {
        entries: getReadingEntries(driver, userId, v),
        cycle: getCycleState(driver, userId, v).currentCycle,
      },
    ]),
  );
  const mine = byVersion.get(version) ?? { entries: [], cycle: 1 };
  const all = [...byVersion.values()];
  const depth = mergeDepthMaps(all.map((v) => depthByChapter(v.entries)));
  // 성경 전체 통독 횟수 = 1,189장 중 가장 적게 읽은 장의 깊이 (FR-58).
  // 회차를 세지 않는 이유: 부분 목표로 회차가 오르면 회차마다 1,189장이 차지 않아
  // 영원히 0독이 되고, 창세기를 1회차에 읽고 출애굽기를 2회차에 읽은 사람을 설명하지 못한다.
  const completed = cyclesInRange(depth, BIBLE_BOOKS);
  const readKeys = readKeysForCycle(mine.entries, mine.cycle);
  // 배지는 "지금까지 지나간 모든 장"으로 센다 — 받은 배지는 사라지지 않아야 한다.
  // 역본을 합치는 것만으로는 부족하다: 완독하면 그 역본이 다음 회차로 올라가 현재 회차가
  // 비므로, 완독하는 순간 창세기 완독·구약 완독 배지가 통째로 사라진다.
  // depth의 키가 바로 그 집합이다(역본·회차를 모두 가로지른 읽은 장).
  const everRead = new Set(depth.keys());
  // 배지는 "그날 몇 장"까지 보므로 날짜만이 아니라 날짜별 수를 받는다.
  // 연속 기록은 그 날짜들에서 그대로 나온다 — 같은 것을 두 번 묻지 않는다
  const days = getReadDayCounts(driver, userId);
  const readDates = days.map((d) => d.date);
  const streak = currentStreak(readDates, todayISO());
  return {
    userId,
    version,
    // 로그아웃해 게스트로 돌아왔을 때 "기록이 사라졌다"고 오해하지 않도록 화면이 쓴다
    otherAccountData: hasOtherUserReading(driver, userId),
    entries: mine.entries,
    cycle: mine.cycle,
    completed,
    readKeys,
    depth,
    maxDepth: maxOf(depth),
    readDates,
    dayCounts: days,
    badges: computeBadges({
      everRead,
      completed,
      streak,
      days,
      noteCount: listChapterNotes(driver, userId).length,
      highlightCount: countVerseHighlights(driver, userId),
    }),
  };
}

/**
 * 장 읽음 기록이 바뀐 뒤의 공통 뒷처리: 회차 승급, 파생 상태 재계산, 새 배지 감지, 백그라운드 동기화.
 * 절 단위 경로(toggle)와 장 단위 경로(setChapterUnit)가 같은 규칙을 쓰도록 한곳에 둔다.
 */
/**
 * 로그인한 계정의 전화번호. Supabase는 번호를 `+` 없이 돌려주기도 하므로 다시 모은다 —
 * 그대로 화면에 넣으면 '821062918111'이 보인다.
 */
async function accountPhone(): Promise<string | null> {
  const raw = await getUserPhone();
  return raw === null ? null : normalizePhone(raw);
}

/**
 * 방금 생긴 세션을 이 기기의 주인으로 삼는다 — 게스트로 쌓은 기록을 계정으로 옮기고,
 * 그 계정의 기록을 다시 읽고 동기화한다. 세 가지 로그인 길이 모두 이 뒷처리를 쓴다.
 *
 * 세션이 없으면(이메일 확인 대기 등) 아무것도 옮기지 않고 그 사정을 그대로 알린다 —
 * 이관을 먼저 해 버리면 들어가지도 못한 계정으로 기록이 넘어가 게스트에게 빈 화면이 남는다.
 */
/**
 * 이 기기를 등록한다 (FR-56). 마지막에 로그인한 기기가 이긴다.
 *
 * 실패해도 로그인을 막지 않는다 — 0005를 적용하지 않은 서버에서는 함수가 없다는 오류가
 * 오는데, 그걸로 로그인을 거부하면 기기 제한이 아니라 로그인 기능이 사라진다.
 */
async function claimThisDevice(): Promise<void> {
  if (!remote) return;
  const mine = await deviceId();
  if (mine.length === 0) return;
  try {
    await remote.claimDevice(mine, deviceKind());
  } catch (error) {
    console.warn('기기를 등록하지 못했습니다:', error);
  }
}

/**
 * 이 기기가 제 자리에서 밀려났는지 본다. 밀려났으면 그 자리의 종류를, 아니면 null을
 * 돌려준다 — 호출부가 로그아웃시키고 화면이 "다른 휴대폰에서 로그인했어요"를 알린다.
 *
 * 서버에 닿지 못한 것을 "다른 기기"로 읽지 않는다. 그랬다가는 지하철에서 앱을 연
 * 사용자가 까닭 없이 로그아웃된다.
 */
async function kickedFromSlot(): Promise<DeviceSlot | null> {
  if (!remote) return null;
  try {
    const kind = deviceKind();
    const [mine, registered] = await Promise.all([deviceId(), remote.registeredDevice(kind)]);
    const verdict = deviceVerdict({ mine, registered });
    if (verdict === 'kicked') return kind;
    // 아직 등록이 없는 자리(이 기능 전에 로그인해 둔 세션, 또는 이 종류의 첫 기기)는
    // 지금 이 기기로 못박는다
    if (verdict === 'claim') await remote.claimDevice(mine, kind);
    return null;
  } catch (error) {
    console.warn('등록된 기기를 확인하지 못했습니다:', error);
    return null;
  }
}

async function adoptSession(
  get: () => ReadingStore,
  set: (partial: Partial<ReadingStore>) => void,
  noSessionMessage: string,
): Promise<void> {
  const uid = await getUserId();
  if (!uid) throw new Error(noSessionMessage);
  reassignUser(getDriver(), GUEST, uid);
  // 로그인한 그 자리에서 이 기기를 등록한다 — 이전 기기는 다음 확인 때 물러난다
  await claimThisDevice();
  const [email, phone] = await Promise.all([getUserEmail(), accountPhone()]);
  // 그 계정이 전에 정해 둔 목표·역본으로 갈아탄다. 처음 로그인하는 계정이면 지금 쓰던
  // 설정이 그 계정으로 옮겨 간다 - 온보딩에서 막 고른 목표를 잃지 않게
  const settings = await adoptSettings(uid, get().settings);
  set({ email, phone, settings, ...loadFor(uid, toTranslation(settings.translation)) });
  // 계정이 바뀌면 알림 시각도 그 계정의 것이다
  void get()
    .syncReminders()
    .catch(() => undefined);
  // 부여는 계정에 붙는다 — 로그인한 그 자리에서 다시 읽지 않으면 아직 무료로 보인다 (FR-63)
  void usePremiumStore.getState().refreshGrant();
  await get().sync();
}

/**
 * 지금 목표에 든 장들 — 회차 승급은 이 범위를 한 바퀴 돌았는지로 본다 (FR-59).
 *
 * 1,189장 기준으로만 승급시키면 시편·잠언만 읽는 사람은 영원히 1회차에 머물고, 시편을 다시
 * 읽을 자리가 없다. 목표가 전체면 예전과 같은 규칙이 된다.
 */
function goalRangeKeys(settings: AppSettings): Set<string> {
  const orders = new Set(goalBookOrders(goalFromSettings(settings), BIBLE_BOOKS));
  return rangeChapterKeys(BIBLE_BOOKS.filter((b) => orders.has(b.order)));
}

/**
 * 목표를 한 바퀴 돌았으면 다음 회차를 연다. 연 회차 번호를 돌려주고, 아니면 null.
 * 회차는 역본별이다 — 개역한글로 한 바퀴 돌아도 WEB은 아직 그 자리다.
 */
function openNextPass(userId: string, version: BibleVersion, settings: AppSettings): number | null {
  const driver = getDriver();
  const passes = completedPassesInRange(
    getReadingEntries(driver, userId, version),
    goalRangeKeys(settings),
  );
  const { currentCycle } = getCycleState(driver, userId, version);
  if (passes < currentCycle) return null;
  const opened = passes + 1;
  upsertCycleState(
    driver,
    userId,
    version,
    { currentCycle: opened, completedCycles: passes },
    now(),
  );
  return opened;
}

function afterChapterWrite(
  get: () => ReadingStore,
  set: (partial: Partial<ReadingStore>) => void,
): void {
  const { userId, version, settings, completed: prevCompleted, badges: prevBadges } = get();
  const opened = openNextPass(userId, version, settings);
  const next = loadFor(userId, version);
  // 새로 획득한 배지 감지 (모달 트리거). 한 번에 여럿이 열릴 때는 **목록 뒤쪽**을 고른다 —
  // 배지 목록은 쉬운 것에서 귀한 것 순이라, 시편을 끝낸 사람에게 "열 장"을 보여 주지 않는다
  const fresh =
    [...BADGES].reverse().find((b) => next.badges.has(b.key) && !prevBadges.has(b.key))?.key ??
    null;
  // 완독 축하는 역본을 합친 수(state.completed)끼리 비교한다 —
  // 역본별 수와 합계를 섞으면 두 역본을 읽는 사용자에게는 영원히 안 뜬다
  set({
    ...next,
    justCompleted: next.completed > prevCompleted,
    newBadge: fresh,
    // 새 회차가 열리면 점이 통째로 비워진다. 까닭을 말하지 않으면 기록을 잃은 줄 안다
    newPass: opened,
  });
  // 온라인이면 백그라운드 동기화 (실패해도 무시 — 오프라인 우선)
  if (remote && userId !== GUEST) void get().sync();
}

/**
 * 설정 한 덩어리를 서버와 맞춘다 (FR-12).
 *
 * 읽음 기록·메모·하이라이트 뒤에 선다. 서버에 설정 표가 아직 없는 설치에서는 여기서
 * 던지는데, 그때 진도는 이미 올라가 있어야 한다. 받은 설정은 updateSettings로 적는다 —
 * 역본이 바뀌면 점·진도를 그 역본 것으로 다시 읽고 리마인더도 OS 스케줄에 반영해야 하는데,
 * 그 일이 전부 거기 한 벌 있다. 권한 팝업만 막는다(askPermission: false).
 */
async function syncSettings(
  get: () => ReadingStore,
  userId: string,
  api: RemoteSettingsApi,
): Promise<void> {
  const { patch, push } = mergeSettings(get().settings, await api.pullUserSettings(userId));
  if (patch !== null) await get().updateSettings(patch, { askPermission: false, autoSync: false });
  if (!push) return;
  // 올리는 값은 적용 뒤의 설정이다 — patch를 적었다면 그쪽이 최신이다
  const settings = get().settings;
  await api.pushUserSettings({
    userId,
    settings: { ...syncedPart(settings) },
    updatedAt: settings.updatedAt,
  });
}

export const useReadingStore = create<ReadingStore>((set, get) => ({
  ready: false,
  userId: GUEST,
  email: null,
  phone: null,
  syncing: false,
  version: 'KRV',
  cycle: 1,
  completed: 0,
  entries: [],
  readKeys: new Set<string>(),
  depth: new Map<string, number>(),
  maxDepth: 0,
  readDates: [],
  otherAccountData: false,
  dayCounts: [],
  settings: DEFAULT_SETTINGS,
  reminderSync: null,
  justCompleted: false,
  badges: new Set<string>(),
  newBadge: null,
  deviceKicked: null,
  newPass: null,

  clearCompleted: () => set({ justCompleted: false }),
  clearBadge: () => set({ newBadge: null }),
  clearDeviceKicked: () => set({ deviceKicked: null }),
  clearNewPass: () => set({ newPass: null }),

  init: async () => {
    // 설정은 계정마다 다르다 - 누구인지부터 가려야 그 사람의 목표를 읽는다
    let userId = GUEST;
    let email: string | null = null;
    let phone: string | null = null;
    let deviceKicked: DeviceSlot | null = null;
    if (remote) {
      const uid = await getUserId();
      if (uid) {
        // 한 계정 한 기기(FR-56): 같은 자리에 다른 기기가 등록했으면 이 기기는 물러난다
        const kicked = await kickedFromSlot();
        if (kicked !== null) {
          await authSignOut();
          deviceKicked = kicked;
        } else {
          userId = uid;
          [email, phone] = await Promise.all([getUserEmail(), accountPhone()]);
        }
      }
    }
    /*
      설정을 계정별로 가르기 전에는 기기 한 칸에만 있었다. 그 칸을 그대로 두고 계정 칸만
      보면, 이미 로그인해 둔 사람은 제 칸이 비어 있어 온보딩부터 다시 보게 된다.
      이 기기에서 처음 보는 계정이면 기기에 있던 설정을 그 계정으로 한 번 옮긴다.
      옮기면서 기기 칸은 비워지므로, 다음에 다른 계정이 들어와도 물려받지 않는다.
    */
    let settings =
      userId === GUEST
        ? await loadSettings(GUEST)
        : await adoptSettings(userId, await loadSettings(GUEST));
    // 본문 정리 로직이 바뀌면 기존(잘못된) 캐시 1회 무효화
    /*
      아래 세 번의 저장은 **사람이 고친 것이 아니라** 이 기기의 상태를 손보는 일이다.
      그래서 고친 시각(updatedAt)을 그대로 둔다. 여기서 지금 시각을 찍으면 막 깐 새 폰이
      "방금 설정을 고친 기기"가 되어, 계정에 쌓아 둔 목표를 제 기본값으로 덮어 버린다
      (특히 goalStartedOn은 새 설치마다 반드시 한 번 찍힌다). 사람의 선택은 온보딩·목표·
      알림 화면이 updateSettings로 적고, 그쪽은 시각을 찍는다.
    */
    const keepStamp = () => ({ updatedAt: settings.updatedAt });
    if ((settings.verseCacheVersion ?? 0) < VERSE_CACHE_VERSION) {
      clearVerseCache(getDriver());
      settings = await saveSettings(userId, {
        verseCacheVersion: VERSE_CACHE_VERSION,
        ...keepStamp(),
      });
    }
    // 0.9.x의 'KJV' 등 번들에 없는 역본 설정을 저장소에서도 한 번 정리한다
    if (!isBundledTranslation(settings.translation)) {
      settings = await saveSettings(userId, {
        translation: toTranslation(settings.translation),
        ...keepStamp(),
      });
    }
    const version = toTranslation(settings.translation);
    // 역본 차원이 없던 때의 기록을 지금 보고 있는 역본 것으로 확정한다 (1회, 설계 §3.4)
    claimLegacyVersion(getDriver(), version);
    // 목표 시작일을 한 번 못박는다 — 비어 있으면 기한이 날마다 밀려 진도 기준이 흐려진다
    if (!settings.goalStartedOn) {
      settings = await saveSettings(userId, { goalStartedOn: todayISO(), ...keepStamp() });
    }
    set({ ready: true, settings, email, phone, deviceKicked, ...loadFor(userId, version) });
    // 저장된 리마인더 설정을 OS 스케줄에 재반영 (권한 팝업은 띄우지 않음)
    // 이미 syncReminders 내부에서 로깅하므로 여기서는 미처리 거부만 막는다
    void get()
      .syncReminders()
      .catch(() => undefined);
    if (remote && userId !== GUEST) await get().sync();
    // 불변식 강제: 장 읽음 = 그 장의 절을 모두 읽음. 절이 덜 찬 장은 안읽음 처리.
    get().reconcileChapters();
  },

  updateSettings: async (patch, options = {}) => {
    const settings = await saveSettings(get().userId, patch);
    set({ settings });
    // 역본을 바꾸면 읽음 기록이 통째로 달라진다 — 점·진도·추천을 그 역본 것으로 다시 읽는다
    if ('translation' in patch) {
      const version = toTranslation(settings.translation);
      if (version !== get().version) {
        set(loadFor(get().userId, version));
        // 불변식(장 읽음 = 그 장의 절을 모두 읽음)은 역본마다 따로 성립해야 한다.
        // 넘어온 역본은 이번 실행에서 아직 검사된 적이 없으므로 여기서 맞춘다.
        get().reconcileChapters();
      }
    }
    if (REMINDER_KEYS.some((key) => key in patch)) {
      // 사용자가 알림을 켜는 변경일 때만 권한 팝업을 띄운다 (온보딩·알림 화면 공통 경로)
      const ask = options.askPermission !== false && patch.reminderOn === true;
      await get().syncReminders({ requestPermission: ask });
    }
    /*
      계정을 따라다니는 값이 바뀌었을 때만 올린다. 말(locale)이나 온보딩 완료처럼 기기에
      남는 값까지 올리면, 내용은 그대로인데 서버의 시각만 밀려 다른 기기가 받을 것도 없는
      동기화를 하게 된다. 실패는 삼킨다 - 오프라인이어도 설정은 이미 기기에 저장됐고,
      다음 동기화(앱 시작·장 읽기·동기화 버튼)가 밀린 변경을 가져간다.
    */
    if (options.autoSync !== false && SYNCED_FIELDS.some((key) => key in patch)) {
      if (remote && get().userId !== GUEST) void get().sync();
    }
  },

  syncReminders: async (options = {}) => {
    try {
      const result = await syncRemindersFromSettings(get().settings, options);
      // 더 최신 동기화에 밀린 결과는 상태를 덮어쓰지 않는다
      if (!result.superseded) set({ reminderSync: result });
      return result;
    } catch (error) {
      console.error('리마인더 동기화 실패:', error);
      throw new Error('알림 예약에 실패했습니다.');
    }
  },

  setGoal: async (goal, reading) => {
    await get().updateSettings({
      ...goalToSettings(goal),
      ...(reading ? { order: reading.order, customOrder: [...reading.customOrder] } : {}),
      // 역본이 바뀌면 updateSettings가 그 역본의 기록으로 점·진도를 다시 읽는다.
      // 아래 openNextPass가 보는 version도 그때 이미 새 역본이다.
      ...(reading?.translation ? { translation: reading.translation } : {}),
    });
    // 이미 다 읽어 둔 범위를 목표로 고르면 그 자리에서 새 회차를 연다 — 아니면 다 채워진
    // 트래커를 보며 체크할 곳이 없다
    const { userId, version, settings } = get();
    const opened = openNextPass(userId, version, settings);
    if (opened !== null) set({ ...loadFor(userId, version), newPass: opened });
  },

  setCheckUnit: async (unit) => {
    await get().updateSettings({ checkUnit: unit });
  },

  setMission: async (target) => {
    await get().updateSettings({ missionTarget: target });
  },

  reconcileChapters: () => {
    const driver = getDriver();
    const { userId, version, cycle } = get();
    const readChapters = getReadingEntries(driver, userId, version).filter(
      (e) => e.cycle === cycle && e.read,
    );
    let cleared = 0;
    for (const e of readChapters) {
      const book = BIBLE_BOOKS.find((b) => b.order === e.bookOrder);
      if (!book) continue;
      const total = book.verses[e.chapter - 1] ?? 0;
      const ref = { userId, version, cycle, bookOrder: e.bookOrder, chapter: e.chapter };
      if (countVerseReads(driver, ref) < total) {
        setChapterRead(driver, { ...ref, read: false, now: now() });
        cleared += 1;
      }
    }
    set(loadFor(userId, version));
    return cleared;
  },

  isRead: (bookOrder, chapter) => get().readKeys.has(chapterKey(bookOrder, chapter)),
  depthOf: (bookOrder, chapter) => get().depth.get(chapterKey(bookOrder, chapter)) ?? 0,

  toggle: (bookOrder, chapter) => {
    // 절 데이터는 건드리지 않는다 — 절 체크 변화에 맞춰 장 행만 따라가는 경로다
    const { cycle, readKeys, userId, version } = get();
    const willRead = !readKeys.has(chapterKey(bookOrder, chapter));
    setChapterRead(getDriver(), {
      userId,
      version,
      cycle,
      bookOrder,
      chapter,
      read: willRead,
      now: now(),
    });
    afterChapterWrite(get, set);
  },

  setChapterUnit: (bookOrder, chapter, read, defer = false) => {
    const { cycle, userId, version, readKeys } = get();
    const book = BIBLE_BOOKS.find((b) => b.order === bookOrder);
    const verseCount = book?.verses[chapter - 1];
    if (!book || verseCount === undefined) {
      // 데이터에 없는 장은 화면에 그려지지 않으므로 정상 경로에서는 올 수 없다
      console.error('장 단위 체크 대상을 찾지 못했습니다:', bookOrder, chapter);
      return;
    }
    setChapterUnitRead(getDriver(), {
      userId,
      version,
      cycle,
      bookOrder,
      chapter,
      verseCount,
      read,
      now: now(),
    });
    if (!defer) {
      afterChapterWrite(get, set);
      return;
    }
    // 드래그 중: 점이 손가락을 바로 따라오도록 읽음 키만 갱신하고(새 Set으로 교체 — 변형하지 않는다)
    // 무거운 집계·동기화는 flushChapterWrites로 미룬다
    const key = chapterKey(bookOrder, chapter);
    if (readKeys.has(key) === read) return;
    const nextKeys = new Set(readKeys);
    if (read) nextKeys.add(key);
    else nextKeys.delete(key);
    set({ readKeys: nextKeys });
  },

  flushChapterWrites: () => {
    afterChapterWrite(get, set);
  },

  sync: async () => {
    const { userId } = get();
    // 올릴 서버가 없거나 게스트면 올릴 것이 없다 — 못 올린 것과는 다르다
    if (!remote || userId === GUEST) return true;
    /*
      이미 돌고 있으면 겹치지 않는다 — 두 동기화가 서로의 커서·상태를 덮어쓴다.
      대신 "한 번 더"를 적어 두고 끝난 뒤에 돈다. 그냥 돌아서면 돌고 있는 동안 고친 설정이
      조용히 빠진다: 목표를 바꾸면 곧바로 동기화가 걸리는데, 그 직전 장을 하나 읽어 이미
      동기화가 돌고 있었다면 그 목표는 다음에 무언가를 할 때까지 서버에 닿지 않는다.
      몇 번을 겹쳐 부르든 한 번만 더 돈다(한 칸짜리 대기표).
    */
    /*
      이미 돌고 있으면 **그것이 끝나기를 함께 기다린다**. 그냥 돌아서면 부른 쪽은 올렸는지
      모르면서 올렸다고 믿는데, 로그아웃 직전이라면 그 믿음이 비싸다.
    */
    if (syncInFlight !== null) {
      syncAgain = true;
      return syncInFlight;
    }

    const run = (async (): Promise<boolean> => {
      set({ syncing: true });
      let ok = true;
      try {
        await runSync(getDriver(), remote, userId, now());
        await syncSettings(get, userId, remote);
      } catch (error) {
        // 오프라인/네트워크 오류로는 멈추지 않는다 (로컬 우선). 다만 올리지 못했다는 것은
        // 사실대로 돌려준다 — 삼킨 것을 성공으로 말하지 않는다
        console.warn('동기화에 실패했습니다:', error);
        ok = false;
      }
      set({ syncing: false, ...loadFor(get().userId, get().version) });
      return ok;
    })();

    syncInFlight = run;
    try {
      return await run;
    } finally {
      syncInFlight = null;
      if (syncAgain) {
        syncAgain = false;
        void get().sync();
      }
    }
  },

  signIn: async (email, password) => {
    await authSignIn(email, password);
    await adoptSession(get, set, '로그인 세션을 가져오지 못했습니다.');
  },

  signUp: async (email, password) => {
    await authSignUp(email, password);
    // 이메일 확인이 필요한 설정인 경우 세션이 없다
    await adoptSession(get, set, '확인 메일을 보냈습니다. 메일 인증 후 로그인해 주세요.');
  },

  requestPhoneCode: async (phone, allowSignUp) => {
    const e164 = normalizePhone(phone);
    if (e164 === null) throw new Error('전화번호를 다시 확인해 주세요.');
    await sendPhoneOtp(e164, allowSignUp);
    return e164;
  },

  confirmPhoneCode: async (phone, code) => {
    const e164 = normalizePhone(phone);
    if (e164 === null) throw new Error('전화번호를 다시 확인해 주세요.');
    await verifyPhoneOtp(e164, code);
    await adoptSession(get, set, '인증을 끝내지 못했습니다. 다시 시도해 주세요.');
  },

  signOut: async () => {
    await authSignOut();
    // 목표도 계정의 것이었다 - 기기에 남은 게스트 설정으로 돌아간다
    const settings = await loadSettings(GUEST);
    set({
      email: null,
      phone: null,
      settings,
      ...loadFor(GUEST, toTranslation(settings.translation)),
    });
    void get()
      .syncReminders()
      .catch(() => undefined);
    // 계정을 떠나면 그 계정에 준 프리미엄도 따라가지 않는다
    void usePremiumStore.getState().refreshGrant();
  },

  deleteAccount: async () => {
    const { userId } = get();
    // 게스트에게는 지울 계정이 없다. 화면이 이미 막지만(deletionAvailability), 여기서도
    // 막아 둔다 — 이 자리를 지나면 기기의 기록이 사라진다.
    if (userId === GUEST) throw new Error('로그인한 계정이 없습니다.');

    const driver = getDriver();
    await runDeleteAccount({
      remote,
      deleteLocal: () => deleteUserData(driver, userId),
      signOut: authSignOut,
    });

    // 탈퇴한 뒤의 화면은 게스트다. 구매(premiumStore)는 스토어에 붙어 있어 건드리지 않는다 —
    // 계정을 지운 것이 결제를 환불하는 것은 아니다.
    const settings = await loadSettings(GUEST);
    set({
      email: null,
      phone: null,
      settings,
      ...loadFor(GUEST, toTranslation(settings.translation)),
    });
    void get()
      .syncReminders()
      .catch(() => undefined);
  },
}));
