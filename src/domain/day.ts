// 날짜 계산 - 순수 함수 (Domain).
//
// 날짜는 'YYYY-MM-DD' 문자열로 다루고, 계산은 **UTC 자정 기준으로만** 한다.
// 지역 시간대로 계산하면 서머타임이 있는 날 하루가 23시간이나 25시간이 되어, 하루를
// 더했는데 같은 날이 나오거나 이틀이 건너뛰는 일이 생긴다.
//
// 목표(goal), 주간(week), 챌린지(challengeProgress), 기도제목(post)이 모두 쓴다.

/** 'YYYY-MM-DD'에 `n`일을 더한다. 날짜를 못 읽으면 빈 문자열. */
export function addDays(iso: string, n: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  // NaN 날짜에 toISOString을 부르면 예외가 난다 - 부르는 쪽을 터뜨리지 않는다
  if (Number.isNaN(date.getTime())) return '';
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/**
 * `from`에서 `to`까지의 날 수. `to`가 앞서면 음수.
 *
 * 날짜를 못 읽으면 0을 준다. NaN이 새어 나가면 부르는 쪽의 비교가 조용히 전부 거짓이 되어,
 * 틀린 답 대신 아무 일도 일어나지 않는 것처럼 보인다.
 */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}
