import { cyclesByBook, cyclesInRange, nextCycleProgress } from './cycleDepth';

// 창세기 2장 + 출애굽기 3장짜리 모형 성경
const BOOKS = [
  { order: 1, chapterCount: 2 },
  { order: 2, chapterCount: 3 },
];

function depthOf(pairs: Record<string, number>): Map<string, number> {
  return new Map(Object.entries(pairs));
}

const ALL_ONCE = depthOf({ '1:1': 1, '1:2': 1, '2:1': 1, '2:2': 1, '2:3': 1 });

describe('cyclesInRange — 한 범위를 몇 번 읽었는가', () => {
  it('모든 장을 한 번씩 읽었으면 1회독이다', () => {
    expect(cyclesInRange(ALL_ONCE, BOOKS)).toBe(1);
  });

  it('한 장이라도 빠지면 0회독이다 — 다 읽어야 한 바퀴다', () => {
    const depth = depthOf({ '1:1': 3, '1:2': 3, '2:1': 3, '2:2': 3 });
    expect(cyclesInRange(depth, BOOKS)).toBe(0);
  });

  it('가장 적게 읽은 장이 회독 수를 정한다', () => {
    const depth = depthOf({ '1:1': 5, '1:2': 2, '2:1': 4, '2:2': 4, '2:3': 4 });
    expect(cyclesInRange(depth, BOOKS)).toBe(2);
  });

  it('범위가 비면 0이다', () => {
    expect(cyclesInRange(ALL_ONCE, [])).toBe(0);
  });

  it('장이 없는 책만 있으면 0이다 — 0회독을 1회독이라 하지 않는다', () => {
    expect(cyclesInRange(ALL_ONCE, [{ order: 9, chapterCount: 0 }])).toBe(0);
  });
});

describe('cyclesByBook — 권별 회독 (프리미엄)', () => {
  it('책마다 따로 센다', () => {
    const depth = depthOf({ '1:1': 2, '1:2': 2, '2:1': 1, '2:2': 0, '2:3': 1 });
    const byBook = cyclesByBook(depth, BOOKS);
    expect(byBook.get(1)).toBe(2);
    expect(byBook.get(2)).toBe(0);
  });

  it('기록이 없는 책도 0으로 자리를 남긴다 — 표에서 빠지면 안 된다', () => {
    const byBook = cyclesByBook(new Map(), BOOKS);
    expect(byBook.get(1)).toBe(0);
    expect(byBook.size).toBe(2);
  });
});

describe('nextCycleProgress — 다음 한 바퀴까지 얼마나 왔는가', () => {
  it('1회독을 마쳤으면 2회독을 향해 센다', () => {
    const depth = depthOf({ '1:1': 2, '1:2': 1, '2:1': 1, '2:2': 1, '2:3': 1 });
    expect(nextCycleProgress(depth, BOOKS)).toEqual({ target: 2, read: 1, total: 5 });
  });

  it('아직 한 바퀴도 못 돌았으면 1회독을 향해 센다', () => {
    const depth = depthOf({ '1:1': 1, '2:1': 1 });
    expect(nextCycleProgress(depth, BOOKS)).toEqual({ target: 1, read: 2, total: 5 });
  });

  it('범위가 비면 셀 것이 없다', () => {
    expect(nextCycleProgress(ALL_ONCE, [])).toEqual({ target: 1, read: 0, total: 0 });
  });
});
