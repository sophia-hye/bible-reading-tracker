// 시작 화면 낙하 아트의 박자 (순수 계산).
//
// 이 화면의 약속은 **"한두 개씩"** 이다. 글자가 300개라 전부를 하나씩 떨어뜨리면 30초가
// 넘고, 한꺼번에 떨어뜨리면 뭉텅이로 나타난다. 그래서 둘로 나눈다:
//
//   1. 또렷이 **떨어지는 글자** 열 개 — 한 번에 한둘만 공중에 있다
//   2. 나머지 글자들은 제자리에서 **서서히 번져 나온다** — 위에서 아래로 세 겹
//
// 보이는 그림의 마지막 모습은 예전과 같다. 바뀌는 것은 그 모습에 **어떻게 도착하는가**뿐이다.
// 숫자를 여기 모아 두는 이유: 간격과 낙하 시간이 어긋나면 "한두 개" 약속이 조용히 깨진다.

/** 또렷이 떨어질 글자 수 */
export const FALLER_COUNT = 10;

/** 글자 하나가 하늘에서 제자리까지 오는 시간 */
export const FALL_MS = 520;

/**
 * 다음 글자가 출발하기까지의 간격.
 *
 * **FALL_MS의 절반보다 커야 한다.** 그보다 좁으면 세 글자가 동시에 공중에 있고, 그것이
 * 사용자가 "뭉텅이"로 보는 상태다 (테스트가 이 조건을 지킨다).
 */
export const GAP_MS = 280;

/** 마지막 글자가 닿은 뒤의 여운 — 버튼이 곧바로 끼어들지 않게 */
export const TAIL_MS = 180;

/** 전체 길이. 따로 적지 않고 계산한다 — 위 숫자를 고치면 함께 따라온다 */
export const TOTAL_MS = GAP_MS * (FALLER_COUNT - 1) + FALL_MS + TAIL_MS;

/** 나머지 글자가 번져 나오는 겹의 수 (위 → 아래) */
export const BLOOM_LAYERS = 3;

/** 한 겹이 나타나기 시작하는 시점 (전체 길이에 대한 비율) */
const BLOOM_FIRST_FROM = 0.12;

/** 겹 사이의 시차 */
const BLOOM_STAGGER = 0.14;

/** 한 겹이 다 나타나는 데 쓰는 길이 — 길수록 은은하다 */
const BLOOM_SPAN = 0.52;

export interface FallTiming {
  /** 출발 시각(ms, 애니메이션 시작 기준) */
  startMs: number;
  /** 제자리에 닿는 시각(ms) */
  endMs: number;
}

/** 떨어지는 글자들의 출발·도착 시각. 순서는 떨어지는 순서(위 → 아래)와 같다 */
export function fallerTimings(): FallTiming[] {
  return Array.from({ length: FALLER_COUNT }, (_, i) => ({
    startMs: i * GAP_MS,
    endMs: i * GAP_MS + FALL_MS,
  }));
}

/**
 * 떨어질 글자를 고른다. `depths`는 글자마다 0(위)~1(아래)의 깊이.
 *
 * 깊이로 줄을 세워 고르게 나눈 뒤 각 칸의 가운데를 집는다 — 무작위로 집으면 어떤 판에서는
 * 열 개가 위쪽에만 몰려, 아래쪽은 번져 나오기만 하고 아무것도 떨어지지 않는다.
 * 결과는 깊이 오름차순이라 위에서 아래로 흐른다.
 */
export function pickFallerIndices(depths: readonly number[], count: number): number[] {
  const byDepth = depths
    .map((depth, index) => ({ depth, index }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index);

  if (byDepth.length <= count) return byDepth.map((g) => g.index);

  const bucket = byDepth.length / count;
  return Array.from(
    { length: count },
    (_, i) => byDepth[Math.min(byDepth.length - 1, Math.floor(bucket * (i + 0.5)))]!.index,
  );
}

/** 이 깊이의 글자가 속한 겹 (0 = 가장 위) */
export function layerOfDepth(depth: number): number {
  const clamped = Math.min(1, Math.max(0, depth));
  return Math.min(BLOOM_LAYERS - 1, Math.floor(clamped * BLOOM_LAYERS));
}

/**
 * 한 겹이 번져 나오는 구간 (전체 길이에 대한 비율).
 *
 * 0에서 시작하지 않는다 — 첫 프레임에 배경이 이미 보이면 처음 떨어지는 글자가 묻힌다.
 */
export function bloomRamp(layer: number): { from: number; to: number } {
  const from = BLOOM_FIRST_FROM + layer * BLOOM_STAGGER;
  return { from, to: Math.min(1, from + BLOOM_SPAN) };
}
