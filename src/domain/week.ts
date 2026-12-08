// 주 단위 날짜 계산 (Domain) — 홈의 "이번 주" 칸에 쓴다.
//
// 날짜는 `YYYY-MM-DD` 문자열로 주고받는다. 읽은 날짜도 그 모양으로 저장되므로
// 비교가 문자열 비교로 끝나고, 시간대·서머타임 계산이 끼어들 자리가 없다.
// 하루의 경계는 UTC다(읽음 기록의 read_at이 UTC ISO라 같은 기준을 쓴다).

/** `YYYY-MM-DD`에 n일을 더한다. 음수면 뺀다. */
export function addDays(iso: string, n: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/**
 * 그 날이 속한 주의 7일 — **월요일부터 일요일까지**.
 * 일요일을 주의 시작으로 보면(getUTCDay의 0=일) 일요일에 주가 넘어가 버려,
 * 일요일에 읽은 기록이 다음 주 칸에 찍힌다.
 */
export function weekDates(today: string): string[] {
  const dayOfWeek = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0=일요일
  const sinceMonday = (dayOfWeek + 6) % 7;
  const monday = addDays(today, -sinceMonday);
  return Array.from({ length: 7 }, (_value, i) => addDays(monday, i));
}
