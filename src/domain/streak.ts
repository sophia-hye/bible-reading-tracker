// 연속 읽기(streak) 계산 — 순수 함수 (Domain).
// 입력은 'YYYY-MM-DD' 날짜 문자열들. today 기준 연속일 수.

function prevDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * 오늘(또는 어제)부터 거꾸로 연속해서 읽은 날 수.
 * 오늘 아직 안 읽었어도 어제까지 이어졌으면 그 streak를 유지(끊기지 않음).
 */
export function currentStreak(dates: string[], today: string): number {
  const set = new Set(dates);
  let cursor = today;
  if (!set.has(cursor)) cursor = prevDay(cursor);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = prevDay(cursor);
  }
  return streak;
}

/**
 * 지금까지 가장 길게 이어 간 날 수.
 *
 * 오늘이 언제인지를 묻지 않는다 - 지나간 기록이기 때문이다. 올해 끊겼어도 작년에 40일을
 * 이어 갔다면 그 40일은 그대로 남는다. 끊긴 날에 지워지는 숫자(currentStreak)만 보여
 * 주면, 한 번 끊긴 사람에게는 쌓아 온 것이 없는 셈이 된다.
 *
 * 받은 목록은 바꾸지 않는다.
 */
export function longestStreak(dates: string[]): number {
  const sorted = [...new Set(dates)].sort();
  let longest = 0;
  let run = 0;
  let expected: string | null = null;
  for (const date of sorted) {
    run = date === expected ? run + 1 : 1;
    if (run > longest) longest = run;
    expected = nextDay(date);
  }
  return longest;
}

/** 읽은 날이 모두 며칠인가. 이어졌는지는 묻지 않는다 */
export function readDayCount(dates: string[]): number {
  return new Set(dates).size;
}
