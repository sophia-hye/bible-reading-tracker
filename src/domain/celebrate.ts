// 축하 연출의 시차 계산 - 순수 함수 (Domain).
//
// 글자 하나마다 Animated.Value를 두면 80개짜리 산에서 80개의 애니메이션이 돈다.
// 대신 0에서 1로 가는 시계 하나를 두고, 글자마다 그 위의 제 구간에서만 들게 한다.
// 이 파일은 그 구간을 정한다.

/** 0..1 시계 위에서 글자 하나가 드는 구간 */
export interface Reveal {
  /** 들기 시작하는 지점 */
  readonly start: number;
  /** 다 든 지점 */
  readonly end: number;
}

const DEFAULT_SHARE = 0.45;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * `total`개 중 `index`번째 글자가 드는 구간.
 *
 * `share`는 글자 하나가 드는 데 쓰는 시계의 몫이다. 크면 글자마다 천천히 들고 서로 많이
 * 겹치며, 작으면 또렷하게 한 자씩 든다.
 *
 * 마지막 글자는 언제나 1에서 끝난다 - 연출이 끝난 화면에 덜 든 글자가 남으면 안 된다.
 */
export function glyphReveal(index: number, total: number, share = DEFAULT_SHARE): Reveal {
  const span = clamp01(share);
  if (total <= 1 || span >= 1) return { start: 0, end: 1 };

  const at = clamp01(index / (total - 1));
  const start = at * (1 - span);
  return { start, end: start + span };
}

/**
 * 아래쪽 글자부터 0, 1, 2... 순서를 매긴다.
 *
 * `ys`는 각 글자의 위에서부터의 거리라서, 값이 클수록 화면 아래다. 산은 바닥부터 쌓여야
 * 쌓이는 것처럼 보이므로 큰 값이 먼저다. 같은 높이면 앞선 자리가 먼저 - 순서가 들쭉날쭉하면
 * 같은 화면이 매번 다르게 보인다.
 *
 * 돌려주는 배열의 i번째는 i번째 글자의 순서다.
 */
export function pileRanks(ys: readonly number[]): number[] {
  const order = ys.map((y, index) => ({ y, index }));
  order.sort((a, b) => (b.y === a.y ? a.index - b.index : b.y - a.y));

  const ranks = new Array<number>(ys.length);
  order.forEach((item, rank) => {
    ranks[item.index] = rank;
  });
  return ranks;
}
