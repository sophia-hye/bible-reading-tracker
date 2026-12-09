// 통독 목표 — 순수 함수 (Domain).
// 목표는 "무엇을(범위) 얼마 동안(기간) 읽을 것인가"다. 회독 목표(cycle.ts의 미션 사다리)는
// "성경을 몇 번 통독할 것인가"로 서로 다른 축이며, 둘은 독립적으로 쓰인다.

import { BibleBook } from '../types/bible';

export type GoalScopeKind = 'whole' | 'preset' | 'books';

export interface GoalPreset {
  id: string;
  nameKo: string;
  nameEn: string;
  /** 포함할 책 order (정경 순) */
  orders: readonly number[];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_v, i) => from + i);
}

/** 자주 쓰는 통독 범위 */
export const GOAL_PRESETS: readonly GoalPreset[] = [
  { id: 'ot', nameKo: '구약', nameEn: 'Old Testament', orders: range(1, 39) },
  { id: 'nt', nameKo: '신약', nameEn: 'New Testament', orders: range(40, 66) },
  { id: 'psalms-proverbs', nameKo: '시편·잠언', nameEn: 'Psalms & Proverbs', orders: [19, 20] },
  { id: 'pentateuch', nameKo: '모세오경', nameEn: 'Pentateuch', orders: range(1, 5) },
  { id: 'gospels', nameKo: '복음서', nameEn: 'Gospels', orders: range(40, 43) },
];

export function findGoalPreset(id: string | null): GoalPreset | null {
  if (id === null) return null;
  return GOAL_PRESETS.find((p) => p.id === id) ?? null;
}

export interface ReadingGoal {
  kind: GoalScopeKind;
  /** kind === 'preset' 일 때의 프리셋 id */
  preset: string | null;
  /** kind === 'books' 일 때 고른 책 order */
  books: readonly number[];
  /** 기간(일). 시작일이 1일째다 */
  days: number;
  /** 시작일 'YYYY-MM-DD'. 빈 문자열이면 아직 시작일이 정해지지 않은 것으로 보고 오늘로 센다 */
  startedOn: string;
}

// ── 날짜 헬퍼: 타임존 영향을 받지 않도록 UTC 자정 기준으로만 계산한다 ──

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * 목표에 포함된 책 order (정경 순, 중복 제거).
 * 범위가 비어 버리면 뜻이 없는 목표이므로 전체로 되돌린다.
 */
export function goalBookOrders(goal: ReadingGoal, books: BibleBook[]): number[] {
  const valid = new Set(books.map((b) => b.order));
  let picked: number[];
  if (goal.kind === 'whole') {
    picked = [...valid];
  } else if (goal.kind === 'preset') {
    picked = [...(findGoalPreset(goal.preset)?.orders ?? [])];
  } else {
    picked = [...goal.books];
  }
  const kept = [...new Set(picked.filter((o) => valid.has(o)))].sort((a, b) => a - b);
  return kept.length > 0 ? kept : [...valid].sort((a, b) => a - b);
}

/** 목표에 포함된 책들 (정경 순) */
export function goalBooks(goal: ReadingGoal, books: BibleBook[]): BibleBook[] {
  const orders = new Set(goalBookOrders(goal, books));
  return books.filter((b) => orders.has(b.order));
}

/** 목표 범위의 총 장 수 */
export function goalChapterTotal(goal: ReadingGoal, books: BibleBook[]): number {
  return goalBooks(goal, books).reduce((s, b) => s + b.chapterCount, 0);
}

/** 목표 기간의 마지막 날 'YYYY-MM-DD' */
export function goalDeadline(goal: ReadingGoal, today?: string): string {
  const start = goal.startedOn || today || '';
  if (!start) return '';
  return addDays(start, Math.max(1, goal.days) - 1);
}

export interface LegacyPlanSettings {
  planId?: unknown;
  customStartOrder?: unknown;
  customEndOrder?: unknown;
  customDays?: unknown;
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

/**
 * 0.9.x의 통독 계획 설정(planId + 직접 설정 범위)을 통독 목표로 옮긴다.
 * 그 설정들은 저장만 되고 읽히지 않았으므로, 사용자가 온보딩에서 고른 뜻을 살려 목표로 이어 준다.
 */
export function legacyPlanToGoal(legacy: LegacyPlanSettings): Omit<ReadingGoal, 'startedOn'> {
  const planId = typeof legacy.planId === 'string' ? legacy.planId : '';
  switch (planId) {
    case 'days-90':
      return { kind: 'whole', preset: null, books: [], days: 90 };
    case 'nt-90':
      return { kind: 'preset', preset: 'nt', books: [], days: 90 };
    case 'psalms-30':
      return { kind: 'preset', preset: 'psalms-proverbs', books: [], days: 30 };
    case 'custom': {
      const from = Math.min(66, positiveInt(legacy.customStartOrder, 1));
      const to = Math.min(66, positiveInt(legacy.customEndOrder, 66));
      const books = from <= to ? range(from, to) : [];
      return { kind: 'books', preset: null, books, days: positiveInt(legacy.customDays, 90) };
    }
    default:
      // 'year-1' 및 알 수 없는 값
      return { kind: 'whole', preset: null, books: [], days: 365 };
  }
}

export interface GoalProgress {
  totalChapters: number;
  readChapters: number;
  /** 0..1 */
  percent: number;
  /** 시작일을 1일째로 센 경과 일수 (최소 1) */
  elapsedDays: number;
  /** 오늘을 포함한 남은 일수. 기간이 지났으면 0 */
  daysLeft: number;
  /** 남은 장을 남은 날로 나눈 하루 분량(올림). 다 읽었으면 0 */
  chaptersPerDay: number;
  /**
   * 어제까지(=지나간 날들 기준) 읽었어야 하는 장 수.
   * 오늘 몫을 넣지 않는 이유: 목표를 세운 날이나 아침에 바로 "뒤처짐"으로 보이면 안 된다.
   * 오늘 읽을 양은 `chaptersPerDay`가 따로 알려준다.
   */
  expectedSoFar: number;
  /** 밀린 장 수. 0 이하면 밀리지 않았다 */
  behind: number;
  done: boolean;
  /** 기간이 끝났는데 아직 다 못 읽음 */
  overdue: boolean;
}

/**
 * 목표 진행 상황.
 * `isRead`는 현재 회차 기준이어야 한다(progress.ts와 같은 전제).
 */
export function goalProgress(
  goal: ReadingGoal,
  books: BibleBook[],
  isRead: (bookOrder: number, chapter: number) => boolean,
  today: string,
): GoalProgress {
  const scoped = goalBooks(goal, books);
  let totalChapters = 0;
  let readChapters = 0;
  for (const book of scoped) {
    totalChapters += book.chapterCount;
    for (let ch = 1; ch <= book.chapterCount; ch += 1) {
      if (isRead(book.order, ch)) readChapters += 1;
    }
  }

  const start = goal.startedOn || today;
  const days = Math.max(0, goal.days);
  const elapsedDays = Math.max(1, daysBetween(start, today) + 1);
  const daysLeft = Math.max(0, days - elapsedDays + 1);

  const remaining = Math.max(0, totalChapters - readChapters);
  const done = totalChapters > 0 && readChapters >= totalChapters;
  const chaptersPerDay = remaining === 0 ? 0 : daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining;
  // 지나간 날 수(오늘 제외)만큼의 몫. 기간이 끝났으면 전량이 기준이다.
  const settledDays = daysLeft === 0 ? days : elapsedDays - 1;
  const expectedSoFar =
    days === 0 ? totalChapters : Math.min(totalChapters, Math.round((totalChapters * settledDays) / days));

  return {
    totalChapters,
    readChapters,
    percent: totalChapters === 0 ? 0 : readChapters / totalChapters,
    elapsedDays,
    daysLeft,
    chaptersPerDay,
    expectedSoFar,
    behind: Math.max(0, expectedSoFar - readChapters),
    done,
    overdue: !done && daysLeft === 0,
  };
}

/**
 * 프리미엄이 없는 사용자에게 실제로 적용되는 목표 (FR-24·49).
 *
 * 책을 직접 고르는 맞춤 계획은 프리미엄 전용이다. 저장된 값은 그대로 두고 판정만 덮는다 —
 * 지우면 구독한 뒤에도 예전에 짜 둔 계획이 돌아오지 않는다(체크 단위와 같은 방식).
 * 0.9.x의 `planId: 'custom'` 사용자도 마이그레이션으로 `kind: 'books'`가 되므로 여기서 걸린다.
 */
export function effectiveGoal(goal: ReadingGoal, canCustomGoal: boolean): ReadingGoal {
  if (canCustomGoal || goal.kind !== 'books') return goal;
  return { ...goal, kind: 'whole', preset: null, books: [] };
}
