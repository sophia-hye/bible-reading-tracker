// 내가 올리는 요약 — 순수 함수 (Domain).
//
// 그룹에 진행을 보여 주려면 남의 진행을 알아야 한다. 그렇다고 읽음 기록을 통째로
// 열어 주면 "누가 몇 월 며칠 몇 시에 무엇을 읽었는지"가 다 보인다. 그래서 각자
// 제 요약만 올린다 — 숫자 넷뿐이고, 그 넷으로 그룹 화면이 모두 그려진다.

import type { DayCount } from './achievements';

export interface ReadingStat {
  /** 지금까지 지나간 장 (역본·회차를 가로지른 수) */
  chaptersTotal: number;
  /** 이번 달에 지나간 장 */
  chaptersMonth: number;
  /** 'YYYY-MM' — 이 수가 어느 달의 것인지 */
  month: string;
  streak: number;
}

/** 날짜의 달 열쇠 'YYYY-MM' */
export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function counted(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function isDay(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}

/**
 * 올릴 요약을 만든다.
 *
 * 달이 바뀌면 이번 달은 0부터 센다 — 지난달 숫자를 들고 가면 리더보드가 달이 바뀐
 * 뒤에도 지난달의 줄을 보여 준다. month를 함께 올리는 것은 그래서다.
 */
export function buildReadingStat(
  days: readonly DayCount[],
  streak: number,
  today: string,
): ReadingStat {
  const month = monthKey(today);
  let chaptersTotal = 0;
  let chaptersMonth = 0;
  for (const day of days) {
    if (!isDay(day.date)) continue;
    const n = counted(day.chapters);
    chaptersTotal += n;
    if (monthKey(day.date) === month) chaptersMonth += n;
  }
  return { chaptersTotal, chaptersMonth, month, streak: counted(streak) };
}
