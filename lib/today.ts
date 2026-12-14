// 오늘 날짜 한 줄 — 세 곳에서 같은 함수를 따로 쓰고 있었다. 한 곳만 UTC 기준을 바꾸면
// 연속 기록과 목표 시작일이 서로 다른 날을 가리키므로 한곳에 둔다.
//
// read_at과 목표 시작일이 모두 UTC 기준 ISO라서 여기서도 UTC로 센다. 자정 전후로 하루가
// 밀려 보일 수 있지만, 기준이 섞이는 쪽이 더 나쁘다(streak가 끊기거나 두 번 센다).

/** 'YYYY-MM-DD' */
export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
