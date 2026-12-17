// 축하 연출의 시차 계산 - 화면 없이 검증한다.

import { glyphReveal, pileRanks } from './celebrate';

describe('glyphReveal', () => {
  it('첫 글자는 시작과 동시에 든다', () => {
    expect(glyphReveal(0, 10).start).toBe(0);
  });

  it('마지막 글자는 정확히 끝에서 다 든다', () => {
    // 끝나기 전에 못 들면 연출이 끝난 화면에 안 보이는 글자가 남는다
    expect(glyphReveal(9, 10).end).toBeCloseTo(1);
  });

  it('모든 구간이 0..1 안에 있다', () => {
    for (let i = 0; i < 40; i += 1) {
      const { start, end } = glyphReveal(i, 40);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeLessThanOrEqual(1);
      expect(end).toBeGreaterThan(start);
    }
  });

  it('뒤 글자가 앞 글자보다 늦게 시작한다', () => {
    let prev = -1;
    for (let i = 0; i < 20; i += 1) {
      const { start } = glyphReveal(i, 20);
      expect(start).toBeGreaterThan(prev);
      prev = start;
    }
  });

  it('글자가 하나뿐이면 구간 전체를 쓴다', () => {
    expect(glyphReveal(0, 1)).toEqual({ start: 0, end: 1 });
  });

  it('share를 키우면 글자마다 더 천천히 든다', () => {
    const quick = glyphReveal(0, 10, 0.2);
    const slow = glyphReveal(0, 10, 0.6);
    expect(slow.end - slow.start).toBeGreaterThan(quick.end - quick.start);
  });

  it('범위를 벗어난 자리도 0..1 안으로 잡아 준다', () => {
    expect(glyphReveal(-5, 10).start).toBe(0);
    expect(glyphReveal(99, 10).end).toBeCloseTo(1);
  });
});

describe('pileRanks', () => {
  it('아래쪽 글자가 먼저 든다', () => {
    // top이 클수록 화면 아래다 - 산은 바닥부터 쌓여야 쌓이는 것처럼 보인다
    expect(pileRanks([0, 100, 50])).toEqual([2, 0, 1]);
  });

  it('모든 자리에 서로 다른 순서를 매긴다', () => {
    const ranks = pileRanks([5, 1, 9, 3, 7]);
    expect([...ranks].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
  });

  it('같은 높이는 앞선 자리가 먼저다', () => {
    expect(pileRanks([10, 10, 10])).toEqual([0, 1, 2]);
  });

  it('빈 목록을 견딘다', () => {
    expect(pileRanks([])).toEqual([]);
  });

  it('원본을 건드리지 않는다', () => {
    const ys = [3, 1, 2];
    pileRanks(ys);
    expect(ys).toEqual([3, 1, 2]);
  });
});
