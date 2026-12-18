// 점 격자(장/절 매트릭스)의 좌표 계산 — 순수 함수 (Domain).
// 드래그로 여러 점을 훑어 체크할 때, 손가락이 어느 점에 있는지 판정하는 데 쓴다.
//
// 화면 절대 좌표를 쓰지 않는다. 손가락을 내려놓은 셀(그 셀의 Pressable이 알려준다)을
// 기준으로 삼고, 거기서부터의 상대 이동량만으로 계산한다. 격자의 화면 위치를 재지 않으므로
// 스크롤 위치, 상태바 높이, 플랫폼별 좌표계 차이에 영향을 받지 않는다.

/**
 * 양쪽 가장자리에서 비워 두어야 하는 폭.
 *
 * iOS는 왼쪽 약 30pt에서 시작하는 가로 끌기를 스와이프 백으로 가져가고,
 * 안드로이드 10+는 양쪽 가장자리 24dp(민감도 설정에 따라 더)를 뒤로가기로 가져간다.
 * 그 띠 안에 점이 놓이면 끌어서 체크하려는 손짓이 화면을 뒤로 넘겨 버린다.
 * RN에는 안드로이드 제외 영역(setSystemGestureExclusionRects) JS API가 없으므로,
 * 점을 띠 밖에 두는 것이 유일한 방법이다.
 */
export const GESTURE_GUTTER = 40;

/** 점이 너무 흩어지지 않게 — 한 책을 한눈에 보는 가로 길이 */
const MAX_COLS = 10;
/** 띠를 지키지 못하더라도 이보다 좁게 쪼개지는 않는다 (아주 좁은 화면) */
const MIN_COLS = 5;

/**
 * 화면 폭에 맞는 열 수 — 격자를 가운데 두면 양옆에 제스처 띠 이상이 남는다.
 * 열 수를 줄이는 쪽을 택한다(칸을 좁히면 점이 작아져 누르기 어려워진다).
 */
export function fitCols(screenWidth: number, cell = 32, gutter = GESTURE_GUTTER): number {
  if (!Number.isFinite(screenWidth) || !Number.isFinite(cell) || cell <= 0) return MIN_COLS;
  const usable = screenWidth - gutter * 2;
  const fits = Math.floor(usable / cell);
  if (!Number.isFinite(fits)) return MIN_COLS;
  return Math.min(MAX_COLS, Math.max(MIN_COLS, fits));
}

export interface DotGridLayout {
  /** 한 행의 칸 수 */
  cols: number;
  /** 칸 한 변의 길이(px) */
  cell: number;
  /** 실제 점 개수 — 마지막 행의 빈 칸을 걸러낸다 */
  count: number;
}

interface Cell {
  col: number;
  row: number;
}

function isSaneLayout(layout: DotGridLayout): boolean {
  return layout.cols > 0 && layout.cell > 0 && layout.count > 0;
}

/** 점 순번(1-based) → 격자 칸 좌표. 범위를 벗어나면 null */
function toCell(position: number, layout: DotGridLayout): Cell | null {
  if (!isSaneLayout(layout)) return null;
  if (!Number.isInteger(position) || position < 1 || position > layout.count) return null;
  const index = position - 1;
  return { col: index % layout.cols, row: Math.floor(index / layout.cols) };
}

/** 격자 칸 좌표 → 점 순번(1-based). 격자 밖이거나 점이 없는 빈 칸이면 null */
function toPosition(cell: Cell, layout: DotGridLayout): number | null {
  if (!isSaneLayout(layout)) return null;
  if (cell.col < 0 || cell.col >= layout.cols || cell.row < 0) return null;
  const position = cell.row * layout.cols + cell.col + 1;
  return position > layout.count ? null : position;
}

/**
 * 손가락을 내려놓은 점(`start`)에서 (dx, dy)만큼 움직였을 때 가리키는 점의 순번(1-based).
 * 격자 밖이거나 빈 칸이면 null.
 */
export function dotFromDelta(
  start: number,
  dx: number,
  dy: number,
  layout: DotGridLayout,
): number | null {
  const from = toCell(start, layout);
  if (!from) return null;
  // 셀 안에서 정확히 어디를 눌렀는지는 알 수 없으므로 칸 중앙을 눌렀다고 본다
  return toPosition(
    { col: from.col + Math.round(dx / layout.cell), row: from.row + Math.round(dy / layout.cell) },
    layout,
  );
}

/**
 * 두 점 사이에 놓인 점들을 지나간 순서대로. `to`를 마지막으로 포함하고 `from`은 제외한다.
 * 손가락이 빠르거나 프레임이 밀려 좌표가 띄어 들어와도 지나간 점을 빠뜨리지 않기 위한 보간.
 */
export function dotsBetween(from: number, to: number, layout: DotGridLayout): number[] {
  const a = toCell(from, layout);
  const b = toCell(to, layout);
  if (!a || !b) return [];
  const steps = Math.max(Math.abs(b.col - a.col), Math.abs(b.row - a.row));
  if (steps === 0) return [];
  const path: number[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const position = toPosition(
      {
        col: Math.round(a.col + ((b.col - a.col) * i) / steps),
        row: Math.round(a.row + ((b.row - a.row) * i) / steps),
      },
      layout,
    );
    if (position !== null && path[path.length - 1] !== position) path.push(position);
  }
  return path;
}

/**
 * 이 움직임을 드래그 체크로 받을지 — 가로로 뚜렷하게 움직였을 때만.
 * 세로 움직임을 가져가면 점 격자 위에서 화면을 스크롤할 수 없게 된다.
 */
export function shouldStartDrag(dx: number, dy: number, threshold = 8): boolean {
  return Math.abs(dx) > threshold && Math.abs(dx) > Math.abs(dy);
}

/**
 * 두 점 사이의 점들을 읽는 차례대로, **양끝을 포함해** 돌려준다 (범위 선택용).
 *
 * `dotsBetween`과 다르다: 그쪽은 손가락이 지나간 격자 경로(대각선 보간)이고,
 * 이쪽은 "23장부터 40장까지"처럼 번호의 범위다. 줄이 바뀌어도 사이가 빠지지 않는다.
 * 누른 순서는 상관없고, 점이 없는 번호는 잘라낸다.
 */
export function dotsInRange(a: number, b: number, count: number): number[] {
  if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(count)) return [];
  const from = Math.max(1, Math.min(a, b));
  const to = Math.min(count, Math.max(a, b));
  const range: number[] = [];
  for (let position = from; position <= to; position += 1) range.push(position);
  return range;
}
