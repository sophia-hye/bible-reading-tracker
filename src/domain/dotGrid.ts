// 점 격자(장/절 매트릭스)의 좌표 계산 — 순수 함수 (Domain).
// 드래그로 여러 점을 훑어 체크할 때, 손가락이 어느 점에 있는지 판정하는 데 쓴다.
//
// 화면 절대 좌표를 쓰지 않는다. 손가락을 내려놓은 셀(그 셀의 Pressable이 알려준다)을
// 기준으로 삼고, 거기서부터의 상대 이동량만으로 계산한다. 격자의 화면 위치를 재지 않으므로
// 스크롤 위치, 상태바 높이, 플랫폼별 좌표계 차이에 영향을 받지 않는다.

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
export function dotFromDelta(start: number, dx: number, dy: number, layout: DotGridLayout): number | null {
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
