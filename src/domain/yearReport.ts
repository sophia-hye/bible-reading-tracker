// 연말 리포트 집계 — 순수 함수 (Domain). 프리미엄 기능.
//
// "그 해에 무엇을 읽었는가"를 센다. 읽음 기록 자체는 역본별이지만(FR-01c) 리포트는
// 역본을 합쳐서 본다 — 개역한글과 WEB을 번갈아 읽은 사람의 한 해가 반씩 갈려 보이면
// 한 해를 돌아보는 글로서 쓸모가 없다. 대신 역본별 기여분을 따로 적어 둔다.

import type { BibleBook } from '../types/bible';

/** 읽음 하나 — 저장소가 날짜까지 꺼내 준 행 */
export interface ReadEvent {
  /** YYYY-MM-DD (read_at의 날짜 부분) */
  date: string;
  version: string;
  bookOrder: number;
  chapter: number;
}

export interface VersionShare {
  version: string;
  chapters: number;
}

export interface YearReport {
  year: number;
  /** 그 해에 읽은 장 수 (같은 장을 두 역본으로 읽으면 2) */
  chapters: number;
  /** 한 장이라도 읽은 날의 수 */
  activeDays: number;
  /** 그 해 안에서 가장 길게 이어진 날 수 */
  longestStreak: number;
  /** 읽은 날 하루 평균 장 수 (소수 첫째 자리) */
  perActiveDay: number;
  /** 그 해에 모든 장을 읽은 책 (order 오름차순) */
  booksFinished: number[];
  busiestMonth: { month: number; chapters: number } | null;
  byVersion: VersionShare[];
  firstDate: string | null;
  lastDate: string | null;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 날짜 문자열이 실제로 그런 날인지 — '2026-13-45'를 받아 통계를 망치지 않게 */
function monthOf(date: string, year: number): number | null {
  const m = DATE_RE.exec(date);
  if (m === null) return null;
  if (Number(m[1]) !== year) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return Number(m[2]);
}

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86_400_000);
}

/** 정렬된 날짜 목록에서 가장 긴 연속 구간의 길이 */
function longestRun(days: readonly string[]): number {
  if (days.length === 0) return 0;
  let best = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    run = dayNumber(days[i]!) - dayNumber(days[i - 1]!) === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

export function yearReport(
  events: readonly ReadEvent[],
  books: readonly BibleBook[],
  year: number,
): YearReport {
  const chapterCounts = new Map(books.map((b) => [b.order, b.chapterCount]));
  const months = new Map<number, number>();
  const days = new Set<string>();
  const versions = new Map<string, number>();
  /** 책 → 그 해에 읽은 장 번호 (역본 합산) */
  const readByBook = new Map<number, Set<number>>();
  let chapters = 0;

  for (const event of events) {
    const month = monthOf(event.date, year);
    if (month === null) continue;
    const total = chapterCounts.get(event.bookOrder);
    // 저장값이 깨져 범위 밖 장이 들어오면 센 수가 전체보다 커진다 — 버린다
    if (total === undefined || !Number.isInteger(event.chapter)) continue;
    if (event.chapter < 1 || event.chapter > total) continue;

    chapters += 1;
    days.add(event.date);
    months.set(month, (months.get(month) ?? 0) + 1);
    versions.set(event.version, (versions.get(event.version) ?? 0) + 1);
    const seen = readByBook.get(event.bookOrder) ?? new Set<number>();
    seen.add(event.chapter);
    readByBook.set(event.bookOrder, seen);
  }

  const sortedDays = [...days].sort();
  const booksFinished = [...readByBook.entries()]
    .filter(([order, seen]) => seen.size === chapterCounts.get(order))
    .map(([order]) => order)
    .sort((a, b) => a - b);

  // 같은 장 수면 앞선 달 — 뒤에서부터 덮어쓰면 연말이 늘 이긴다
  let busiestMonth: { month: number; chapters: number } | null = null;
  for (const month of [...months.keys()].sort((a, b) => a - b)) {
    const count = months.get(month)!;
    if (busiestMonth === null || count > busiestMonth.chapters)
      busiestMonth = { month, chapters: count };
  }

  const byVersion = [...versions.entries()]
    .map(([version, count]) => ({ version, chapters: count }))
    .sort((a, b) => b.chapters - a.chapters || a.version.localeCompare(b.version));

  return {
    year,
    chapters,
    activeDays: days.size,
    longestStreak: longestRun(sortedDays),
    perActiveDay: days.size === 0 ? 0 : Math.round((chapters / days.size) * 10) / 10,
    booksFinished,
    busiestMonth,
    byVersion,
    firstDate: sortedDays[0] ?? null,
    lastDate: sortedDays[sortedDays.length - 1] ?? null,
  };
}
