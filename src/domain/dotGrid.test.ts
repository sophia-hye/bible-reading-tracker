import {
  dotFromDelta,
  dotsBetween,
  dotsInRange,
  fitCols,
  GESTURE_GUTTER,
  shouldStartDrag,
} from './dotGrid';

// 10열 × 32px, 25개 점 → 3행(마지막 행은 5칸만 채워짐)
const L = { cols: 10, cell: 32, count: 25 };

describe('dotFromDelta — 시작 점에서의 상대 이동', () => {
  it('움직이지 않으면 시작 점', () => {
    expect(dotFromDelta(1, 0, 0, L)).toBe(1);
    expect(dotFromDelta(13, 0, 0, L)).toBe(13);
  });

  it('한 칸 이상 가야 다음 점 — 칸 중앙을 눌렀다고 본다', () => {
    expect(dotFromDelta(1, 15, 0, L)).toBe(1);
    expect(dotFromDelta(1, 16, 0, L)).toBe(2);
    expect(dotFromDelta(1, 32, 0, L)).toBe(2);
    expect(dotFromDelta(1, 96, 0, L)).toBe(4);
  });

  it('왼쪽으로 끌면 앞 점', () => {
    expect(dotFromDelta(5, -64, 0, L)).toBe(3);
  });

  it('아래로 끌면 열 수만큼 건너뛴다', () => {
    expect(dotFromDelta(1, 0, 32, L)).toBe(11);
    expect(dotFromDelta(1, 64, 64, L)).toBe(23);
  });

  it('행 밖으로 나가면 다음 행으로 넘어가지 않고 격자 밖', () => {
    // 10번(1행 끝)에서 오른쪽으로 한 칸 → 11번(2행 첫 칸)이 아니라 null
    expect(dotFromDelta(10, 32, 0, L)).toBeNull();
    expect(dotFromDelta(1, -32, 0, L)).toBeNull();
  });

  it('점이 없는 빈 칸과 격자 위쪽은 null', () => {
    expect(dotFromDelta(21, 160, 0, L)).toBeNull(); // 26번 자리
    expect(dotFromDelta(1, 0, -32, L)).toBeNull();
  });

  it('시작 점이 범위를 벗어나면 null', () => {
    expect(dotFromDelta(0, 0, 0, L)).toBeNull();
    expect(dotFromDelta(26, 0, 0, L)).toBeNull();
    expect(dotFromDelta(1.5, 0, 0, L)).toBeNull();
  });

  it('격자가 비정상이면 null', () => {
    expect(dotFromDelta(1, 0, 0, { cols: 0, cell: 32, count: 5 })).toBeNull();
    expect(dotFromDelta(1, 0, 0, { cols: 10, cell: 0, count: 5 })).toBeNull();
    expect(dotFromDelta(1, 0, 0, { cols: 10, cell: 32, count: 0 })).toBeNull();
  });
});

describe('dotsBetween — 지나간 점 보간', () => {
  it('같은 점이면 비어 있다', () => {
    expect(dotsBetween(5, 5, L)).toEqual([]);
  });

  it('한 행을 쓸면 사이의 점을 순서대로, 끝 점을 포함한다', () => {
    expect(dotsBetween(2, 6, L)).toEqual([3, 4, 5, 6]);
  });

  it('왼쪽으로 쓸면 역순', () => {
    expect(dotsBetween(6, 2, L)).toEqual([5, 4, 3, 2]);
  });

  it('바로 옆 점은 그 점만', () => {
    expect(dotsBetween(2, 3, L)).toEqual([3]);
  });

  it('행을 가로지르면 격자 위를 직선으로 지난다', () => {
    // (col0,row0) → (col0,row2): 11, 21
    expect(dotsBetween(1, 21, L)).toEqual([11, 21]);
  });

  it('대각선은 행과 열을 함께 옮긴다', () => {
    // (0,0) → (2,2): (1,1)=12, (2,2)=23
    expect(dotsBetween(1, 23, L)).toEqual([12, 23]);
  });

  it('먼 대각선은 격자 위 직선을 따른다', () => {
    // 1번(0,0) → 25번(4,2): 가로 4칸이 기준이라 (1,1)·(2,1)·(3,2)·(4,2)를 지난다
    expect(dotsBetween(1, 25, L)).toEqual([12, 13, 24, 25]);
  });

  it('지나간 점은 늘 실제 점 범위 안이다 — 마지막 행의 빈 칸을 넘지 않는다', () => {
    // 21번(0,2)에서 오른쪽 끝(9,2)까지 쓸어도 25번에서 멈춘다
    const path = dotsBetween(21, 25, L);
    expect(path).toEqual([22, 23, 24, 25]);
    expect(path.every((position) => position <= L.count)).toBe(true);
  });

  it('범위 밖 점이 섞이면 비어 있다', () => {
    expect(dotsBetween(1, 99, L)).toEqual([]);
    expect(dotsBetween(99, 1, L)).toEqual([]);
  });
});

describe('shouldStartDrag — 드래그로 받을 움직임', () => {
  it('가로로 뚜렷하게 움직이면 드래그', () => {
    expect(shouldStartDrag(20, 3)).toBe(true);
    expect(shouldStartDrag(-20, 3)).toBe(true);
  });

  it('세로 움직임은 스크롤에 양보한다', () => {
    expect(shouldStartDrag(10, 40)).toBe(false);
    expect(shouldStartDrag(0, 40)).toBe(false);
  });

  it('손가락 떨림 정도는 탭으로 둔다', () => {
    expect(shouldStartDrag(5, 1)).toBe(false);
    expect(shouldStartDrag(8, 0)).toBe(false);
  });
});

describe('fitCols — 시스템 뒤로가기 띠를 피하는 열 수', () => {
  /** 격자를 가운데 두었을 때 한쪽에 남는 여백 */
  const margin = (width: number, cell = 32) => (width - fitCols(width, cell) * cell) / 2;

  it.each([320, 360, 375, 390, 393, 412, 430])(
    '%ipt 화면에서 양옆에 제스처 띠(40pt) 이상을 남긴다',
    (width) => {
      expect(margin(width)).toBeGreaterThanOrEqual(GESTURE_GUTTER);
    },
  );

  it('흔한 화면 폭의 열 수', () => {
    expect(fitCols(393)).toBe(9); // iPhone 15/16
    expect(fitCols(360)).toBe(8); // 안드로이드 다수
    expect(fitCols(320)).toBe(7); // iPhone SE 1세대
  });

  it('넓은 화면에서도 10열을 넘지 않는다 — 점이 흩어지면 한 책을 한눈에 못 본다', () => {
    expect(fitCols(768)).toBe(10);
    expect(fitCols(1024)).toBe(10);
  });

  it('너무 좁으면 최소 5열은 지킨다 (띠보다 읽기가 먼저다)', () => {
    expect(fitCols(200)).toBe(5);
    expect(fitCols(0)).toBe(5);
  });

  it('칸 크기를 줄이면 열이 늘어난다', () => {
    expect(fitCols(360, 28)).toBe(10);
  });

  it('말이 안 되는 입력에도 최소 열을 돌려준다', () => {
    expect(fitCols(Number.NaN)).toBe(5);
    expect(fitCols(-100)).toBe(5);
    expect(fitCols(360, 0)).toBe(5);
  });
});

describe('dotsInRange — 범위 선택(시작 탭 → 끝 탭)', () => {
  it('두 점 사이를 읽는 차례대로, 양끝을 포함해 돌려준다', () => {
    expect(dotsInRange(3, 7, 25)).toEqual([3, 4, 5, 6, 7]);
  });

  it('거꾸로 눌러도 같다 — 끝 점을 먼저 누를 수도 있다', () => {
    expect(dotsInRange(7, 3, 25)).toEqual([3, 4, 5, 6, 7]);
  });

  it('같은 점을 두 번 누르면 그 점 하나', () => {
    expect(dotsInRange(5, 5, 25)).toEqual([5]);
  });

  it('점 개수를 넘는 범위는 잘라낸다', () => {
    expect(dotsInRange(23, 40, 25)).toEqual([23, 24, 25]);
  });

  it('1보다 작은 쪽도 잘라낸다', () => {
    expect(dotsInRange(0, 3, 25)).toEqual([1, 2, 3]);
  });

  it('점이 없으면 빈 배열', () => {
    expect(dotsInRange(1, 3, 0)).toEqual([]);
  });

  it('정수가 아니면 빈 배열 — 계산이 틀린 호출을 조용히 넘기지 않는다', () => {
    expect(dotsInRange(1.5, 3, 25)).toEqual([]);
    expect(dotsInRange(1, Number.NaN, 25)).toEqual([]);
  });

  it('범위 전체가 점 밖이면 빈 배열', () => {
    expect(dotsInRange(30, 40, 25)).toEqual([]);
  });
});
