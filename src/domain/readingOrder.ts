// 통독 순서 — 순수 함수 (Domain).
// 목표(무엇을 얼마 동안)가 범위를 정하면, 순서는 그 범위를 "어떤 차례로" 지날지 정한다.
// 오늘 읽을 분량 추천(recommend.ts)이 이 순서대로 첫 미독 장을 찾는다.

import { BibleBook, LAST_OT_ORDER } from '../types/bible';

export type ReadingOrder = 'canonical' | 'nt-first' | 'genre' | 'custom';

export const READING_ORDERS: readonly ReadingOrder[] = ['canonical', 'nt-first', 'genre', 'custom'];

export function isReadingOrder(value: unknown): value is ReadingOrder {
  return typeof value === 'string' && (READING_ORDERS as readonly string[]).includes(value);
}

function byOrder(books: readonly BibleBook[]): BibleBook[] {
  return [...books].sort((a, b) => a.order - b.order);
}

/**
 * 받은 책들을 읽기 순서대로 — 입력은 바꾸지 않는다.
 *
 * - `canonical`: 창세기 → 요한계시록
 * - `nt-first`: 신약 27권을 먼저 읽고 구약 39권
 * - `genre`: 같은 종류끼리 모아서. 장르 순서는 정경에서 처음 나온 차례를 따르므로
 *   율법 → 역사 → 시가 → 예언 → 복음 → 서신이 되고, 사도행전이 역사서와 함께,
 *   요한계시록이 예언서로 끝에 온다(정경 순서와 달라지는 두 자리).
 * - `custom`: 사용자가 짠 차례(`custom`, 책 order 배열). 거기 없는 권은 뒤에 정경 순서로
 *   붙어 한 권도 빠지지 않는다 — 지정이 비면 정경 순서와 같다.
 *
 * 장르 차례는 **받은 책들** 안에서 처음 나온 순서다. 그래서 일부 권만 넘기면 차례가 달라질 수
 * 있다(사도행전만 든 역사서는 복음서 뒤로 간다). 고른 범위에서도 정경의 장르 차례를 쓰려면
 * `readingSequence`를 쓴다.
 */
export function orderBooks(
  books: readonly BibleBook[],
  order: ReadingOrder,
  custom: readonly number[] = [],
): BibleBook[] {
  const canonical = byOrder(books);
  if (order === 'canonical') return canonical;

  if (order === 'custom') {
    const byBookOrder = new Map(canonical.map((book) => [book.order, book]));
    const picked: BibleBook[] = [];
    for (const bookOrder of custom) {
      const book = byBookOrder.get(bookOrder);
      // 범위 밖이거나 이미 담은 권은 건너뛴다 — 저장된 차례가 범위보다 넓거나 겹칠 수 있다
      if (!book) continue;
      byBookOrder.delete(bookOrder);
      picked.push(book);
    }
    return [...picked, ...canonical.filter((book) => byBookOrder.has(book.order))];
  }

  if (order === 'nt-first') {
    return [
      ...canonical.filter((book) => book.order > LAST_OT_ORDER),
      ...canonical.filter((book) => book.order <= LAST_OT_ORDER),
    ];
  }

  // 장르를 처음 만난 차례로 모은다 (Map은 삽입 순서를 지킨다)
  const groups = new Map<string, BibleBook[]>();
  for (const book of canonical) {
    const group = groups.get(book.genre);
    if (group) group.push(book);
    else groups.set(book.genre, [book]);
  }
  return [...groups.values()].flat();
}

/**
 * 고른 범위를 읽기 순서대로. 전체 정경으로 순서를 먼저 세우고 고른 권만 남긴다 —
 * 장르 차례(율법 → 역사 → 시가 → 예언 → 복음 → 서신)가 어떤 권을 골랐는지에 따라
 * 흔들리지 않게 하기 위해서다.
 */
export function readingSequence(
  allBooks: readonly BibleBook[],
  selected: readonly BibleBook[],
  order: ReadingOrder,
  custom: readonly number[] = [],
): BibleBook[] {
  const wanted = new Set(selected.map((book) => book.order));
  return orderBooks(allBooks, order, custom).filter((book) => wanted.has(book.order));
}

/**
 * 읽는 중인 권의 앞뒤 권.
 *
 * 읽기 화면은 권 하나의 장만 늘어놓는다. 마지막 장에서 어디로 갈지는 목표의 읽기 차례가
 * 정한다 — 나훔과 하박국을 고른 사람에게 나훔 다음은 하박국이지, 정경의 스바냐가 아니다.
 *
 * 차례 밖의 권을 들춰 보는 중이면 정경 순서의 이웃을 준다. 목표에 없는 권이라고 해서
 * 책에서 책으로 넘어가지 못할 까닭은 없다.
 */
export function neighborBooks(
  sequence: readonly BibleBook[],
  allBooks: readonly BibleBook[],
  bookOrder: number,
): { prev: BibleBook | null; next: BibleBook | null } {
  const at = sequence.findIndex((book) => book.order === bookOrder);
  const list = at === -1 ? byOrder(allBooks) : sequence;
  const index = at === -1 ? list.findIndex((book) => book.order === bookOrder) : at;
  if (index === -1) return { prev: null, next: null };
  return {
    prev: list[index - 1] ?? null,
    next: list[index + 1] ?? null,
  };
}

/** 두 권의 자리를 맞바꾼다 — 목록에 없는 권이 섞이면 그대로 둔다 */
export function swapBookOrders(orders: readonly number[], a: number, b: number): number[] {
  const from = orders.indexOf(a);
  const to = orders.indexOf(b);
  const next = [...orders];
  if (from === -1 || to === -1) return next;
  next[from] = b;
  next[to] = a;
  return next;
}

/** 한 권을 맨 앞으로 — 66권을 한 칸씩 올리지 않아도 되게 */
export function moveBookOrderToFront(orders: readonly number[], bookOrder: number): number[] {
  const from = orders.indexOf(bookOrder);
  if (from <= 0) return [...orders];
  const next = [...orders];
  next.splice(from, 1);
  next.unshift(bookOrder);
  return next;
}
