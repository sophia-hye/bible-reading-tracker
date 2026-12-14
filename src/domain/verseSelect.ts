// 절 여러 개를 끌어서 고르기 — 순수 함수 (Domain). 설계 §5.6.
//
// 손가락이 지나간 세로 위치를 절 번호로 바꾼다. 절마다 높이가 달라(글이 길고 짧다)
// 계산으로 알 수 없으므로 화면이 재어 준 띠(band)를 받는다.
//
// 세로로 끄는 손짓은 스크롤과 같다. 그래서 **길게 누른 뒤에만** 고르기가 시작된다 —
// 바로 뺏으면 본문을 손가락으로 넘길 수 없다.

export interface VerseBand {
  verse: number;
  /** 본문 안에서의 위쪽 끝 */
  top: number;
  /** 아래쪽 끝 */
  bottom: number;
}

/**
 * 이 위치에 있는 절. 띠 사이 빈틈이나 본문 밖이면 가장 가까운 절로 본다 —
 * 손가락이 글자 사이 여백에 있다고 선택이 끊기면 범위가 중간에 비어 버린다.
 */
export function verseAtY(bands: readonly VerseBand[], y: number): number | null {
  if (bands.length === 0) return null;
  let nearest: VerseBand | null = null;
  let nearestGap = Number.POSITIVE_INFINITY;
  for (const band of bands) {
    if (y >= band.top && y < band.bottom) return band.verse;
    const gap = y < band.top ? band.top - y : y - band.bottom;
    if (gap < nearestGap) {
      nearestGap = gap;
      nearest = band;
    }
  }
  return nearest === null ? null : nearest.verse;
}

/** 고른 범위의 절 번호들. 위아래 어느 쪽으로 끌었든 작은 수부터 */
export function versesBetween(from: number, to: number): number[] {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const out: number[] = [];
  for (let v = start; v <= end; v += 1) out.push(v);
  return out;
}

/**
 * 고른 절들에 공통으로 그어진 색. 서로 다르거나 하나라도 비어 있으면 null이다 —
 * 그래야 색 고르기가 "지금 이 색"을 거짓으로 말하지 않는다.
 */
export function commonColor<T extends string>(
  verses: readonly number[],
  colorOf: (verse: number) => T | undefined,
): T | null {
  if (verses.length === 0) return null;
  const first = colorOf(verses[0]!);
  if (first === undefined) return null;
  for (const verse of verses) {
    if (colorOf(verse) !== first) return null;
  }
  return first;
}
