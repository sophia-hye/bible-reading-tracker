import { bumpAtEnd, isAtEnd, OVER_SCROLL_IDLE, OVER_SCROLL_WINDOW_MS } from './overScroll';

describe('bumpAtEnd — 끝에서 올린 손짓을 센다', () => {
  it('한 번으로는 넘기지 않는다 — 마지막 절을 읽을 틈을 준다', () => {
    const r = bumpAtEnd(OVER_SCROLL_IDLE, 1000);
    expect(r.advance).toBe(false);
    expect(r.state.count).toBe(1);
  });

  it('이어진 두 번째에 넘긴다', () => {
    const first = bumpAtEnd(OVER_SCROLL_IDLE, 1000);
    const second = bumpAtEnd(first.state, 1500);
    expect(second.advance).toBe(true);
  });

  it('넘긴 뒤에는 처음부터 센다 — 한 번 더 올렸다고 두 장이 넘어가지 않는다', () => {
    const first = bumpAtEnd(OVER_SCROLL_IDLE, 1000);
    const second = bumpAtEnd(first.state, 1200);
    expect(second.state).toEqual(OVER_SCROLL_IDLE);
    const third = bumpAtEnd(second.state, 1300);
    expect(third.advance).toBe(false);
  });

  it('시간 창을 넘긴 손짓은 이어 붙이지 않는다', () => {
    const first = bumpAtEnd(OVER_SCROLL_IDLE, 1000);
    const late = bumpAtEnd(first.state, 1000 + OVER_SCROLL_WINDOW_MS + 1);
    expect(late.advance).toBe(false);
    expect(late.state.count).toBe(1);
  });

  it('창 경계는 이어진 것으로 본다', () => {
    const first = bumpAtEnd(OVER_SCROLL_IDLE, 1000);
    const edge = bumpAtEnd(first.state, 1000 + OVER_SCROLL_WINDOW_MS);
    expect(edge.advance).toBe(true);
  });
});

describe('isAtEnd — 본문 끝에 닿았는가', () => {
  it('딱 끝이면 닿은 것이다', () => {
    expect(isAtEnd(600, 1000, 400)).toBe(true);
  });

  it('몇 px 모자라도 닿은 것으로 본다 — 기기마다 오차가 있다', () => {
    expect(isAtEnd(590, 1000, 400)).toBe(true);
  });

  it('한참 위면 닿지 않은 것이다', () => {
    expect(isAtEnd(100, 1000, 400)).toBe(false);
  });

  it('본문이 화면보다 짧으면 늘 끝이다', () => {
    expect(isAtEnd(0, 200, 400)).toBe(true);
  });
});
