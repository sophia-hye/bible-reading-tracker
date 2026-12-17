// 본문 끝에서 한 번 더 올리면 다음 장 — 순수 함수 (Domain). 설계 §5.5.
//
// 끝에 닿자마자 넘기면 마지막 절을 읽기도 전에 화면이 바뀐다. 그래서 **끝에서 올리는 손짓을
// 두 번** 받는다. 한 번은 "끝까지 왔구나", 두 번째가 "넘겨 달라"는 뜻이다.
//
// 두 번째가 한참 뒤에 오면 그것은 이어진 손짓이 아니라 다시 읽으러 온 사람이다. 그래서
// 시간 창을 둔다.

/** 두 번째 손짓을 이어진 것으로 볼 시간 (ms) */
export const OVER_SCROLL_WINDOW_MS = 1500;

/** 넘기기까지 필요한 손짓 수 */
export const OVER_SCROLL_NEEDED = 2;

/** 끝에서 올린 손짓이 몇 번 쌓였는지. lastAt은 마지막 손짓 시각(ms) */
export interface OverScrollState {
  count: number;
  lastAt: number;
}

export const OVER_SCROLL_IDLE: OverScrollState = { count: 0, lastAt: 0 };

export interface OverScrollResult {
  state: OverScrollState;
  /** 다음 장으로 넘길 것인가 */
  advance: boolean;
}

/**
 * 끝에서 올리는 손짓 하나를 받는다.
 *
 * 시간 창을 넘겨 들어온 손짓은 처음부터 다시 센다 — 아까 끝에 닿았던 것과 이어 붙이면
 * 한참 뒤에 무심코 올린 한 번에 장이 넘어간다.
 */
export function bumpAtEnd(state: OverScrollState, nowMs: number): OverScrollResult {
  const continued = state.count > 0 && nowMs - state.lastAt <= OVER_SCROLL_WINDOW_MS;
  const count = (continued ? state.count : 0) + 1;
  if (count >= OVER_SCROLL_NEEDED) {
    // 넘긴 뒤에는 처음부터 — 한 번 더 올렸다고 두 장이 넘어가면 읽던 자리를 잃는다
    return { state: OVER_SCROLL_IDLE, advance: true };
  }
  return { state: { count, lastAt: nowMs }, advance: false };
}

/** 본문 끝에 닿았는가. 기기마다 1~2px 오차가 있어 여유를 둔다 */
export function isAtEnd(offsetY: number, contentHeight: number, viewportHeight: number): boolean {
  const slack = 24;
  return offsetY + viewportHeight >= contentHeight - slack;
}
