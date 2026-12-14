// 달력 한 달의 칸 배치 — 순수 함수 (Domain).
//
// 날짜 계산은 모두 UTC 자정 기준으로 한다. 기기 시간대를 섞으면 월말·월초가 하루씩 밀려
// 다른 달의 날짜가 이 달 칸에 들어온다(goal.ts와 같은 규칙).

/** 'YYYY-MM' */
export type Month = string;

function parse(month: Month): { year: number; monthIndex: number } {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  return { year, monthIndex };
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 그 달의 날짜 수 */
export function daysInMonth(month: Month): number {
  const { year, monthIndex } = parse(month);
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** 달을 앞뒤로 옮긴다 */
export function shiftMonth(month: Month, delta: number): Month {
  const { year, monthIndex } = parse(month);
  const d = new Date(Date.UTC(year, monthIndex + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** 'YYYY-MM-DD'가 속한 달 */
export function monthOf(date: string): Month {
  return date.slice(0, 7);
}

/**
 * 일요일로 시작하는 주 단위 칸. 그 달이 아닌 자리는 null이다 —
 * 앞뒤 달 날짜를 채워 넣으면 "읽은 날" 점이 어느 달 것인지 헷갈린다.
 */
export function monthGrid(month: Month): Array<Array<string | null>> {
  const { year, monthIndex } = parse(month);
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const total = daysInMonth(month);

  const cells: Array<string | null> = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(`${month}-${pad(day)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
