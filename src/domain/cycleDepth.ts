// 깊이로 세는 회독 — 순수 함수 (Domain). 설계 §3.5b.
//
// 회독을 "몇 번째 회차인가"로 세면 부분 목표를 읽는 사람의 기록을 말할 수 없다. 시편·잠언만
// 읽는 사람은 1,189장을 채울 일이 없고, 시편·잠언 1회독과 모세오경 1회독을 더해 "성경 0.3회독"
// 이라 부르면 거짓말이 된다.
//
// 그래서 장마다 "몇 번 읽었는가"(깊이)를 바탕으로, 범위를 정해 놓고 센다.
//
//   어떤 범위의 회독 수 = 그 범위에 든 모든 장의 깊이 중 최솟값
//
// 한 장이라도 0이면 그 범위는 0회독이다. 더하지 않고 범위별로 따로 적는 것이, 읽은 사람을
// 속이지 않는 유일한 셈법이다. 전체(1,189장)는 무료, 권별은 프리미엄이다(FR-58).

import { chapterKey } from './chapterKey';

/** 회독을 셀 때 책에서 필요한 것은 번호와 장 수뿐이다 */
export interface CountableBook {
  order: number;
  chapterCount: number;
}

function depthAt(depth: Map<string, number>, order: number, chapter: number): number {
  return depth.get(chapterKey(order, chapter)) ?? 0;
}

/**
 * 이 범위를 몇 번 읽었는가. 범위가 비었거나 장이 하나도 없으면 0.
 *
 * 전체 회독은 BIBLE_BOOKS 전부를, 목표 회독은 목표에 든 책만 넘기면 된다.
 */
export function cyclesInRange(depth: Map<string, number>, books: readonly CountableBook[]): number {
  let min = Number.POSITIVE_INFINITY;
  for (const book of books) {
    for (let chapter = 1; chapter <= book.chapterCount; chapter += 1) {
      const d = depthAt(depth, book.order, chapter);
      if (d < min) min = d;
      // 0을 만나면 더 볼 것이 없다 — 이 범위는 아직 한 바퀴도 아니다
      if (min === 0) return 0;
    }
  }
  return Number.isFinite(min) ? min : 0;
}

/** 권별 회독 수. 기록이 없는 책도 0으로 자리를 남긴다 */
export function cyclesByBook(
  depth: Map<string, number>,
  books: readonly CountableBook[],
): Map<number, number> {
  const byBook = new Map<number, number>();
  for (const book of books) byBook.set(book.order, cyclesInRange(depth, [book]));
  return byBook;
}

/** 이 범위에 든 장들의 열쇠. 회차 승급 판정에 쓴다 */
export function rangeChapterKeys(books: readonly CountableBook[]): Set<string> {
  const keys = new Set<string>();
  for (const book of books) {
    for (let chapter = 1; chapter <= book.chapterCount; chapter += 1) {
      keys.add(chapterKey(book.order, chapter));
    }
  }
  return keys;
}

export interface NextCycle {
  /** 지금 향하고 있는 회독 수 */
  target: number;
  /** 그 회독에 이미 닿은 장 수 */
  read: number;
  /** 범위의 전체 장 수 */
  total: number;
}

/** 다음 한 바퀴까지 얼마나 왔는가 */
export function nextCycleProgress(
  depth: Map<string, number>,
  books: readonly CountableBook[],
): NextCycle {
  const target = cyclesInRange(depth, books) + 1;
  let read = 0;
  let total = 0;
  for (const book of books) {
    for (let chapter = 1; chapter <= book.chapterCount; chapter += 1) {
      total += 1;
      if (depthAt(depth, book.order, chapter) >= target) read += 1;
    }
  }
  return { target, read, total };
}
