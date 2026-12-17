// 앱 설정 (온보딩 선택값 등) — AsyncStorage에 로컬 저장.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { legacyPlanToGoal, type GoalScopeKind, type ReadingGoal } from '../src/domain/goal';
import { isReadingOrder, type ReadingOrder } from '../src/domain/readingOrder';
import { localeFromTag, type UiLocale } from '../src/domain/uiLocale';
import type { ThemeChoice } from '../src/domain/theme';
import { TOTAL_BOOKS } from '../src/types/bible';
import { GUEST_USER } from '../src/domain/userId';

export type Locale = UiLocale;

/**
 * 기기가 쓰는 말. 처음 켠 사람에게 어느 말로 말을 걸지의 첫 짐작이다.
 *
 * Intl이 없는 환경(구형 JS 엔진)에서는 던지므로 감싼다 — 말을 못 알아냈다고 앱이 서면 안 된다.
 * 알아내지 못하면 한국어다(이 앱이 선 자리가 거기다). 사람이 고르고 나면 그 선택이 이긴다.
 */
export function deviceLocale(): Locale {
  try {
    return localeFromTag(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'ko';
  }
}

/** 읽음 체크 단위 — 절 하나하나 체크할지, 장 단위로 체크할지 */
export type CheckUnit = 'verse' | 'chapter';

export interface AppSettings {
  onboardingDone: boolean;
  locale: Locale;
  /**
   * 밝게/어둡게. 기기마다 따로 둔다 - 동기화하지 않는다(SYNCED_FIELDS에 없다).
   * 낮에 쓰는 폰과 밤에 쓰는 태블릿이 같을 까닭이 없고, locale과 같은 결이다.
   */
  theme: ThemeChoice;
  translation: string; // 번들 역본 — 'KRV' | 'WEB' (0.9.x의 'KJV'는 WEB으로 보정)
  order: ReadingOrder; // 통독을 어떤 차례로 — src/domain/readingOrder.ts 참조
  customOrder: number[]; // order === 'custom' — 사용자가 짠 책 order 차례
  // 통독 목표 — 무엇을(범위) 얼마 동안(기간) 읽을 것인가. src/domain/goal.ts 참조
  goalKind: GoalScopeKind;
  goalPreset: string | null; // goalKind === 'preset'
  goalBooks: number[]; // goalKind === 'books' — 고른 책 order
  goalDays: number;
  goalStartedOn: string; // 'YYYY-MM-DD'. 빈 값이면 아직 시작일이 정해지지 않음
  checkUnit: CheckUnit;
  reminderOn: boolean;
  reminderTime: string; // 'HH:MM'
  reminderDays: number[]; // 0(월)..6(일)
  missionTarget: number | null; // null = 자동(사다리 추천)
  verseCacheVersion: number; // 본문 캐시 무효화용
  /**
   * 이 기기가 설정을 마지막으로 고친 시각(ISO). 빈 값이면 아직 한 번도 고치지 않았다.
   * 서버와 견주어 늦게 고친 쪽을 택하는 데만 쓴다 (lib/settingsSync.ts).
   */
  updatedAt: string;
}

/**
 * 기기 한 곳에 두던 설정 열쇠. 로그인하지 않은 동안의 설정이 여기 남는다.
 * 예전 그대로 둔다 - 열쇠를 바꾸면 이미 쓰던 사람의 설정이 통째로 사라진다.
 */
const DEVICE_KEY = 'brt_settings';

/**
 * 설정은 **계정마다 따로** 둔다.
 *
 * 한 칸에 몰아 두면 나중에 로그인한 쪽이 앞사람의 설정을 덮어쓴다. 전화번호로 로그인해
 * 모세오경 60일을 걸어 둔 뒤 다른 계정으로 들어가면, 며칠 전에 그 계정으로 정해 둔
 * 시편·잠언 90일 대신 모세오경이 목표로 뜬다. 읽은 기록은 계정별로 갈라 두면서 그 기록이
 * 무엇을 향하는지(목표·역본)는 갈라 두지 않은 탓이다.
 */
export function settingsKey(userId: string): string {
  return userId === GUEST_USER ? DEVICE_KEY : `${DEVICE_KEY}:${userId}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingDone: false,
  locale: 'ko',
  theme: 'system',
  translation: 'KRV',
  order: 'canonical',
  customOrder: [],
  goalKind: 'whole',
  goalPreset: null,
  goalBooks: [],
  goalDays: 365,
  goalStartedOn: '',
  // 기존 사용자의 동작을 유지한다 — 절 단위가 0.9.x까지의 유일한 체크 방식이었다
  checkUnit: 'verse',
  reminderOn: true,
  reminderTime: '21:00',
  reminderDays: [0, 1, 2, 3, 4, 5, 6],
  missionTarget: null,
  verseCacheVersion: 0,
  updatedAt: '',
};

/** 설정에 저장된 목표를 도메인 모델로 */
export function goalFromSettings(settings: AppSettings): ReadingGoal {
  return {
    kind: settings.goalKind,
    preset: settings.goalPreset,
    books: settings.goalBooks,
    days: settings.goalDays,
    startedOn: settings.goalStartedOn,
  };
}

/** 목표를 설정 패치로 — 시작일을 함께 못박아 기한이 날마다 밀리지 않게 한다 */
export function goalToSettings(goal: ReadingGoal): Partial<AppSettings> {
  return {
    goalKind: goal.kind,
    goalPreset: goal.preset,
    goalBooks: [...goal.books],
    goalDays: goal.days,
    goalStartedOn: goal.startedOn,
  };
}

const GOAL_KINDS: readonly GoalScopeKind[] = ['whole', 'preset', 'books'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 책 order 목록을 1..66 정수만, 중복 없이, 적힌 차례대로 */
function bookOrderList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const value of raw) {
    if (Number.isInteger(value) && value >= 1 && value <= TOTAL_BOOKS) seen.add(value as number);
  }
  return [...seen];
}

/**
 * 저장소에서 온 값을 믿지 않고 모양을 맞춘다 — 목표(범위·기간)와 읽기 방식(순서·체크 단위).
 * 깨진 값 하나가 진도 계산을 NaN으로 물들이거나(날짜) 홈 화면을 떨어뜨린다(책 목록이 배열이 아닐 때).
 * 읽기 순서도 함께 — 0.9.x가 검역 없이 저장해 둔 값이 그대로 추천 경로에 들어오기 때문이다.
 */
function sanitizeSettings(settings: AppSettings): AppSettings {
  const rawDays = Number(settings.goalDays);
  const books = bookOrderList(settings.goalBooks);
  return {
    ...settings,
    goalKind: GOAL_KINDS.includes(settings.goalKind)
      ? settings.goalKind
      : DEFAULT_SETTINGS.goalKind,
    goalPreset: typeof settings.goalPreset === 'string' ? settings.goalPreset : null,
    goalBooks: books,
    goalDays:
      Number.isFinite(rawDays) && rawDays > 0 ? Math.floor(rawDays) : DEFAULT_SETTINGS.goalDays,
    goalStartedOn:
      typeof settings.goalStartedOn === 'string' && ISO_DATE.test(settings.goalStartedOn)
        ? settings.goalStartedOn
        : '',
    checkUnit: settings.checkUnit === 'chapter' ? 'chapter' : 'verse',
    order: isReadingOrder(settings.order) ? settings.order : DEFAULT_SETTINGS.order,
    customOrder: bookOrderList(settings.customOrder),
    updatedAt: typeof settings.updatedAt === 'string' ? settings.updatedAt : '',
  };
}

/**
 * 저장된 설정을 현재 모양으로 맞춘다.
 * 0.9.x는 통독 계획(planId·custom 범위)을 저장만 하고 읽지 않았다 — 그 선택을 목표로 옮긴다.
 */
export function migrateSettings(raw: Record<string, unknown>): AppSettings {
  const { planId, customStartOrder, customEndOrder, customDays, ...rest } = raw;
  const merged = sanitizeSettings({
    ...DEFAULT_SETTINGS,
    ...rest,
  } as AppSettings);
  if (typeof raw.goalKind === 'string') return merged;
  const goal = legacyPlanToGoal({
    planId,
    customStartOrder,
    customEndOrder,
    customDays,
  });
  return {
    ...merged,
    ...goalToSettings({ ...goal, startedOn: merged.goalStartedOn }),
  };
}

/**
 * 본문 캐시 버전 — 올리면 기존 캐시가 1회 비워진다.
 * 2: 본문을 앱에 번들하면서, 더 이상 쓰지 않는 외부 API 캐시를 한 번 비운다.
 */
export const VERSE_CACHE_VERSION = 2;

export async function loadSettings(userId: string = GUEST_USER): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(settingsKey(userId));
    // 저장된 설정이 없다 = 처음 켠 것이다. 그때만 기기의 말을 따른다 —
    // 한 번이라도 저장된 뒤에는 사람이 고른 말(또는 고르지 않고 둔 말)이 이긴다
    return raw
      ? migrateSettings(JSON.parse(raw) as Record<string, unknown>)
      : { ...DEFAULT_SETTINGS, locale: deviceLocale() };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * 설정을 고치면 고친 시각을 함께 찍는다 — 기기 둘이 같은 계정을 볼 때 늦게 고친 쪽을
 * 가리는 유일한 근거다 (lib/settingsSync.ts). 동기화가 서버 값을 내려 적을 때는 서버
 * 시각을 patch로 넘기므로 그 값이 이긴다 — 여기서 지금 시각을 찍으면 받은 설정이
 * 곧바로 "이 기기가 방금 고친 것"이 되어 다음 동기화에서 서버로 되돌아간다.
 */
export async function saveSettings(
  userId: string,
  patch: Partial<AppSettings>,
): Promise<AppSettings> {
  const current = await loadSettings(userId);
  const next: AppSettings = {
    ...current,
    ...patch,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  await AsyncStorage.setItem(settingsKey(userId), JSON.stringify(next));
  return next;
}

/**
 * 로그인한 계정에 설정을 넘긴다.
 *
 * 계정에 제 설정이 있으면 그것이 이긴다 - 전에 그 계정으로 정한 목표가 돌아와야 한다.
 * 없으면(이 기기에서 처음 로그인하는 계정) 지금 쓰던 설정을 그 계정으로 옮긴다. 온보딩에서
 * 막 목표를 고르고 가입한 사람이 그 자리에서 목표를 잃으면 안 된다.
 *
 * 옮긴 뒤 기기 쪽은 비운다. 읽은 기록도 로그인할 때 계정으로 옮겨 가고(reassignUser) 게스트
 * 자리는 비는데, 설정만 남겨 두면 다음 사람이 로그인했을 때 앞사람의 목표를 물려받는다.
 * 말과 본문 캐시 버전은 계정이 아니라 기기의 것이므로 남긴다.
 */
export async function adoptSettings(userId: string, current: AppSettings): Promise<AppSettings> {
  if (userId === GUEST_USER) return current;
  try {
    const raw = await AsyncStorage.getItem(settingsKey(userId));
    if (raw !== null) return migrateSettings(JSON.parse(raw) as Record<string, unknown>);
    await AsyncStorage.setItem(settingsKey(userId), JSON.stringify(current));
    await AsyncStorage.setItem(
      DEVICE_KEY,
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        locale: current.locale,
        verseCacheVersion: current.verseCacheVersion,
      }),
    );
    return current;
  } catch {
    // 저장소가 말을 듣지 않아도 화면은 지금 설정으로 간다 - 다음 저장 때 다시 쓰인다
    return current;
  }
}

// ── 시간 헬퍼 (reminderTime은 'HH:MM' 24시간 형식) ──

/** 'HH:MM' → Date (오늘 날짜의 해당 시각) */
export function hhmmToDate(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 21, m ?? 0, 0, 0);
  return d;
}

/** Date → 'HH:MM' */
export function dateToHhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 'HH:MM' → '오전/오후 h:mm' */
export function formatKoTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const hour = h ?? 21;
  const min = m ?? 0;
  const ampm = hour < 12 ? '오전' : '오후';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${ampm} ${h12}:${String(min).padStart(2, '0')}`;
}
