// 트래커가 어디를 보여 주고 어디를 잠글 것인가 — 순수 함수 (Domain).
//
// 부분 목표(예: 시편·잠언 90일)를 읽는 동안 트래커에서 66권을 다 체크할 수 있으면 목표가
// 뜻을 잃는다. 그래서 목표 밖 책은 **보이되 체크할 수 없게** 한다 — 숨기지 않는 이유는
// 둘이다. 전체 진도 감각이 사라지고, 다음에 읽을 곳을 둘러볼 수 없게 된다.
//
// 그리고 트래커를 열면 목표가 있는 섹션이 먼저 보이게 한다. 시편·잠언을 읽는 사람이
// 창세기부터 스크롤해 내려가야 한다면 매일 쓰는 화면이 매일 불편하다.

export interface TrackerScopeInput {
  /** 목표에 든 책 order (src/domain/goal.ts의 goalBookOrders) */
  goalOrders: readonly number[];
  /** 트래커가 그리는 책들. 그리는 차례(정경 순) 그대로여야 한다 */
  books: readonly { order: number; genre: string }[];
}

/** 목표가 모든 책을 덮는가 — 덮으면 잠글 것도, 올려 둘 곳도 없다 */
function coversAll({ goalOrders, books }: TrackerScopeInput): boolean {
  if (goalOrders.length === 0) return true;
  const inGoal = new Set(goalOrders);
  return books.every((b) => inGoal.has(b.order));
}

/**
 * 트래커를 열 때 맨 위로 올려 둘 섹션(장르). 올려 둘 곳이 없으면 null.
 *
 * 목표가 여러 섹션에 걸치면 가장 앞 섹션을 고른다 — 읽는 차례가 그쪽부터다.
 */
export function focusGenre(input: TrackerScopeInput): string | null {
  if (coversAll(input)) return null;
  const inGoal = new Set(input.goalOrders);
  return input.books.find((b) => inGoal.has(b.order))?.genre ?? null;
}

/** 목표 밖 책을 잠글 것인가. 목표가 비었거나 전체면 잠그지 않는다 */
export function locksOutsideGoal(input: TrackerScopeInput): boolean {
  return !coversAll(input);
}
