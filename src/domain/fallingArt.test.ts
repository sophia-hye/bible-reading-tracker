import {
  BLOOM_LAYERS,
  FALLER_COUNT,
  FALL_MS,
  GAP_MS,
  TOTAL_MS,
  bloomRamp,
  fallerTimings,
  layerOfDepth,
  pickFallerIndices,
} from './fallingArt';

/** 어느 순간에 공중에 떠 있는 글자가 가장 많을 때 그 수 */
function peakInFlight(timings: ReadonlyArray<{ startMs: number; endMs: number }>): number {
  const marks = timings.flatMap((t) => [t.startMs, t.endMs]);
  let peak = 0;
  for (const at of marks) {
    const flying = timings.filter((t) => t.startMs <= at && at < t.endMs).length;
    if (flying > peak) peak = flying;
  }
  return peak;
}

describe('fallerTimings — 한두 개씩 떨어진다', () => {
  it('같은 순간에 떠 있는 글자가 둘을 넘지 않는다 (이 화면의 약속)', () => {
    expect(peakInFlight(fallerTimings())).toBeLessThanOrEqual(2);
  });

  it('글자 수만큼 있고 일정한 간격으로 출발한다', () => {
    const timings = fallerTimings();
    expect(timings).toHaveLength(FALLER_COUNT);
    for (let i = 1; i < timings.length; i++) {
      expect(timings[i]!.startMs - timings[i - 1]!.startMs).toBe(GAP_MS);
    }
  });

  it('하나하나가 같은 시간 동안 떨어지고, 마지막 글자도 전체 길이 안에 닿는다', () => {
    const timings = fallerTimings();
    for (const t of timings) expect(t.endMs - t.startMs).toBe(FALL_MS);
    expect(timings[timings.length - 1]!.endMs).toBeLessThanOrEqual(TOTAL_MS);
  });

  it('전체 길이가 3초 남짓이다 — 버튼을 기다리는 시간이다', () => {
    expect(TOTAL_MS).toBeGreaterThan(2500);
    expect(TOTAL_MS).toBeLessThan(4000);
  });
});

describe('pickFallerIndices — 떨어지는 글자를 고른다', () => {
  /** 깊이 0(위)에서 1(아래)까지 고르게 깔린 글자 300개 */
  const depths = Array.from({ length: 300 }, (_, i) => i / 299);

  it('요청한 수만큼, 겹치지 않게 고른다', () => {
    const picked = pickFallerIndices(depths, FALLER_COUNT);
    expect(picked).toHaveLength(FALLER_COUNT);
    expect(new Set(picked).size).toBe(FALLER_COUNT);
  });

  it('위에서 아래 순서다 — 떨어지는 흐름이 위에서 아래로 흐르도록', () => {
    const picked = pickFallerIndices(depths, FALLER_COUNT);
    const order = picked.map((i) => depths[i]!);
    expect([...order]).toEqual([...order].sort((a, b) => a - b));
  });

  it('깔때기 전체에 퍼진다 — 위쪽에서만 떨어지지 않는다', () => {
    const picked = pickFallerIndices(depths, FALLER_COUNT);
    const order = picked.map((i) => depths[i]!);
    expect(order[0]!).toBeLessThan(0.2);
    expect(order[order.length - 1]!).toBeGreaterThan(0.8);
  });

  it('같은 입력에 같은 결과다 — 렌더마다 다른 글자가 떨어지면 안 된다', () => {
    expect(pickFallerIndices(depths, FALLER_COUNT)).toEqual(
      pickFallerIndices(depths, FALLER_COUNT),
    );
  });

  it('글자가 요청보다 적으면 있는 만큼만 고른다', () => {
    expect(pickFallerIndices([0, 0.5, 1], 11)).toHaveLength(3);
    expect(pickFallerIndices([], 11)).toEqual([]);
  });
});

describe('layerOfDepth / bloomRamp — 나머지 글자가 번져 나오는 순서', () => {
  it('깊이에 따라 층이 갈린다 (위가 먼저)', () => {
    expect(layerOfDepth(0)).toBe(0);
    expect(layerOfDepth(0.5)).toBe(1);
    expect(layerOfDepth(1)).toBe(BLOOM_LAYERS - 1);
  });

  it('층마다 늦게 시작해 아래로 번진다', () => {
    for (let layer = 1; layer < BLOOM_LAYERS; layer++) {
      expect(bloomRamp(layer).from).toBeGreaterThan(bloomRamp(layer - 1).from);
    }
  });

  it('첫 층은 바로 시작하지 않고, 마지막 층도 끝나기 전에 다 나타난다', () => {
    // 0에서 시작하면 첫 프레임에 배경이 이미 보여 "떨어지는 글자"가 묻힌다
    expect(bloomRamp(0).from).toBeGreaterThan(0);
    expect(bloomRamp(BLOOM_LAYERS - 1).to).toBeLessThanOrEqual(1);
  });

  it('모든 층이 서서히 나타난다 — 구간이 충분히 길어야 은은하다', () => {
    for (let layer = 0; layer < BLOOM_LAYERS; layer++) {
      const { from, to } = bloomRamp(layer);
      expect(to - from).toBeGreaterThan(0.3);
    }
  });
});
