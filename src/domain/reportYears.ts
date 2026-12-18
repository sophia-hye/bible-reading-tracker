// 연말 리포트에서 고를 수 있는 해 — 순수 함수 (Domain).
//
// 앱이 없던 해의 리포트는 "0장"이 아니라 **거짓말**이다. 그 해에도 성경을 읽었을 수 있는데
// 앱에 기록이 없을 뿐이고, 화면은 그것을 "읽지 않은 해"처럼 보여 준다. 그래서 기록이 있을 수
// 없는 해는 아예 고르지 못하게 한다.

/**
 * 이 앱으로 기록을 남길 수 있었던 첫 해.
 *
 * 2027년 출시이고 2026년은 시험 사용 기간이다 — 그때 쌓은 기록은 진짜이므로 남겨 둔다.
 */
export const FIRST_RECORD_YEAR = 2026;

/**
 * 고를 수 있는 해들, 최근부터.
 *
 * `back`은 최대 몇 해까지 거슬러 보여 줄지다. 앱이 오래되어 해가 쌓여도 화면 한 줄을
 * 넘기지 않기 위함이고, 첫 해보다 앞서가지는 않는다.
 */
export function reportYears(
  thisYear: number,
  back: number,
  firstYear = FIRST_RECORD_YEAR,
): number[] {
  if (back < 1) return [];
  // 아직 첫 해가 오지 않았다면(시계가 틀어진 기기) 올해 하나만 준다 — 빈 줄을 보여 주지 않는다
  if (thisYear < firstYear) return [thisYear];
  const oldest = Math.max(firstYear, thisYear - back + 1);
  const years: number[] = [];
  for (let y = thisYear; y >= oldest; y -= 1) years.push(y);
  return years;
}
