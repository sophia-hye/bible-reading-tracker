import { BIBLE_BOOKS } from '../data/bibleData';
import {
  isReadingOrder,
  moveBookOrderToFront,
  neighborBooks,
  orderBooks,
  readingSequence,
  READING_ORDERS,
  swapBookOrders,
} from './readingOrder';
import { recommendNext } from './recommend';
import { LAST_OT_ORDER, TOTAL_BOOKS } from '../types/bible';

const names = (books: { nameKo: string }[]) => books.map((b) => b.nameKo);
const orders = (books: { order: number }[]) => books.map((b) => b.order);
const pick = (...wanted: number[]) => BIBLE_BOOKS.filter((b) => wanted.includes(b.order));

describe('isReadingOrder', () => {
  it('아는 순서만 통과시킨다', () => {
    for (const order of READING_ORDERS) expect(isReadingOrder(order)).toBe(true);
    expect(isReadingOrder('random')).toBe(false);
    expect(isReadingOrder(undefined)).toBe(false);
    expect(isReadingOrder(1)).toBe(false);
  });
});

describe('orderBooks — canonical', () => {
  it('정경 순서 그대로', () => {
    const result = orderBooks(BIBLE_BOOKS, 'canonical');
    expect(result).toHaveLength(TOTAL_BOOKS);
    expect(names(result)[0]).toBe('창세기');
    expect(names(result).at(-1)).toBe('요한계시록');
    expect(orders(result)).toEqual(orders(BIBLE_BOOKS));
  });

  it('뒤섞여 들어와도 order 오름차순으로 세운다', () => {
    expect(orders(orderBooks(pick(40, 1, 20), 'canonical'))).toEqual([1, 20, 40]);
  });
});

describe('orderBooks — nt-first', () => {
  it('신약 27권을 먼저, 그다음 구약 39권', () => {
    const result = orderBooks(BIBLE_BOOKS, 'nt-first');
    expect(result).toHaveLength(TOTAL_BOOKS);
    expect(names(result)[0]).toBe('마태복음');
    expect(orders(result)[26]).toBe(TOTAL_BOOKS);
    expect(names(result)[27]).toBe('창세기');
    expect(names(result).at(-1)).toBe('말라기');
  });

  it('각 진영 안에서는 정경 순서를 지킨다', () => {
    const result = orders(orderBooks(BIBLE_BOOKS, 'nt-first'));
    const nt = result.slice(0, TOTAL_BOOKS - LAST_OT_ORDER);
    const ot = result.slice(TOTAL_BOOKS - LAST_OT_ORDER);
    expect(nt).toEqual([...nt].sort((a, b) => a - b));
    expect(ot).toEqual([...ot].sort((a, b) => a - b));
  });

  it('목표가 구약뿐이면 구약만 나온다', () => {
    expect(orders(orderBooks(pick(1, 2, 19), 'nt-first'))).toEqual([1, 2, 19]);
  });
});

describe('orderBooks — genre', () => {
  const result = orderBooks(BIBLE_BOOKS, 'genre');

  it('66권이 빠짐없이, 중복 없이 들어 있다', () => {
    expect(result).toHaveLength(TOTAL_BOOKS);
    expect(new Set(orders(result)).size).toBe(TOTAL_BOOKS);
  });

  it('같은 장르는 끊기지 않고 붙어 있다', () => {
    const seen = new Set<string>();
    let previous = '';
    for (const book of result) {
      if (book.genre !== previous) {
        // 한 번 지나간 장르가 다시 나오면 흩어진 것이다
        expect(seen.has(book.genre)).toBe(false);
        seen.add(book.genre);
        previous = book.genre;
      }
    }
  });

  it('장르는 정경에서 처음 나온 순서를 따른다 — 율법·역사·시가·예언·복음·서신', () => {
    const genres: string[] = [];
    for (const book of result) if (!genres.includes(book.genre)) genres.push(book.genre);
    expect(genres).toEqual([
      '오경',
      '역사서',
      '시가서',
      '대선지서',
      '소선지서',
      '복음서',
      '바울서신',
      '일반서신',
      '예언서',
    ]);
  });

  it('사도행전은 역사서와 함께 읽는다 — 정경 순서와 달라지는 자리', () => {
    const acts = orders(result).indexOf(44);
    const joshua = orders(result).indexOf(6);
    const job = orders(result).indexOf(18);
    expect(acts).toBeGreaterThan(joshua);
    expect(acts).toBeLessThan(job);
  });

  it('요한계시록은 예언서로 맨 끝에 온다', () => {
    expect(names(result).at(-1)).toBe('요한계시록');
  });

  it('장르 안에서는 정경 순서를 지킨다', () => {
    const history = orders(result.filter((b) => b.genre === '역사서'));
    expect(history).toEqual([...history].sort((a, b) => a - b));
  });

  it('고른 권만 들어오면 그 안에서 처음 나온 장르 차례를 쓴다', () => {
    // 이 세 권만 보면 역사서(사도행전)가 복음서(마태복음)보다 뒤에 처음 나온다
    expect(orders(orderBooks(pick(44, 1, 40), 'genre'))).toEqual([1, 40, 44]);
  });
});

describe('orderBooks — custom (사용자 지정)', () => {
  it('지정한 차례를 그대로 쓴다', () => {
    expect(orders(orderBooks(pick(1, 19, 40), 'custom', [40, 1, 19]))).toEqual([40, 1, 19]);
  });

  it('지정에 없는 권은 뒤에 정경 순서로 붙인다 — 한 권도 빠뜨리지 않는다', () => {
    expect(orders(orderBooks(pick(1, 19, 40, 66), 'custom', [40]))).toEqual([40, 1, 19, 66]);
  });

  it('범위 밖의 권이 지정에 섞여 있어도 무시한다', () => {
    expect(orders(orderBooks(pick(1, 19), 'custom', [66, 19, 5, 1]))).toEqual([19, 1]);
  });

  it('같은 권이 두 번 지정돼도 한 번만 나온다', () => {
    expect(orders(orderBooks(pick(1, 19), 'custom', [19, 19, 1]))).toEqual([19, 1]);
  });

  it('지정이 비면 정경 순서와 같다', () => {
    expect(orders(orderBooks(pick(40, 1, 19), 'custom', []))).toEqual([1, 19, 40]);
    expect(orders(orderBooks(BIBLE_BOOKS, 'custom'))).toEqual(
      orders(orderBooks(BIBLE_BOOKS, 'canonical')),
    );
  });

  it('66권 전체를 지정해도 빠짐·중복이 없다', () => {
    const reversed = BIBLE_BOOKS.map((b) => b.order).reverse();
    const result = orders(orderBooks(BIBLE_BOOKS, 'custom', reversed));
    expect(result).toEqual(reversed);
    expect(new Set(result).size).toBe(TOTAL_BOOKS);
  });
});

describe('readingSequence — 고른 범위에 정경의 차례를 적용', () => {
  it('사용자 지정은 고른 권에만 적용된다', () => {
    expect(orders(readingSequence(BIBLE_BOOKS, pick(1, 19, 40), 'custom', [40, 19]))).toEqual([
      40, 19, 1,
    ]);
  });

  it('장르 차례가 고른 권에 따라 흔들리지 않는다', () => {
    // 정경에서는 역사서가 복음서보다 먼저다 → 사도행전이 마태복음보다 앞
    expect(orders(readingSequence(BIBLE_BOOKS, pick(44, 1, 40), 'genre'))).toEqual([1, 44, 40]);
  });

  it('신약 먼저도 고른 권에만 적용된다', () => {
    expect(orders(readingSequence(BIBLE_BOOKS, pick(1, 40, 19), 'nt-first'))).toEqual([40, 1, 19]);
  });

  it('정경 순서는 고른 권을 order 오름차순으로', () => {
    expect(orders(readingSequence(BIBLE_BOOKS, pick(40, 1, 20), 'canonical'))).toEqual([1, 20, 40]);
  });

  it('고른 권이 없으면 빈 목록', () => {
    expect(readingSequence(BIBLE_BOOKS, [], 'genre')).toEqual([]);
  });

  it('전체를 고르면 orderBooks와 같다', () => {
    for (const order of READING_ORDERS) {
      expect(orders(readingSequence(BIBLE_BOOKS, BIBLE_BOOKS, order))).toEqual(
        orders(orderBooks(BIBLE_BOOKS, order)),
      );
    }
  });
});

describe('편집 화면과 홈이 같은 차례를 본다', () => {
  // 선택기는 readingSequence로 목록을 세우고 홈도 같은 함수로 추천 경로를 세운다.
  // 범위를 좁힌 목표에서 두 경로가 어긋나면 "보이는 차례"와 "읽는 차례"가 달라진다.
  it('범위를 좁혀도 두 경로가 일치한다', () => {
    const scope = pick(1, 19, 40, 44, 66);
    const custom = [44, 66, 1];
    const shown = orders(readingSequence(BIBLE_BOOKS, scope, 'custom', custom));
    const recommended = orders(readingSequence(BIBLE_BOOKS, scope, 'custom', custom));
    expect(shown).toEqual(recommended);
    expect(shown).toEqual([44, 66, 1, 19, 40]);
  });

  it('범위 밖 권의 자리는 차례에 남아 있어도 화면에 섞이지 않는다', () => {
    // 66권 전체로 짜 둔 차례를 유지한 채 시편·잠언만 고른 경우
    const full = [43, 19, 20, 1];
    expect(orders(readingSequence(BIBLE_BOOKS, pick(19, 20), 'custom', full))).toEqual([19, 20]);
    // 범위를 되돌리면 짜 둔 차례가 그대로 살아난다
    expect(orders(readingSequence(BIBLE_BOOKS, pick(1, 19, 20, 43), 'custom', full))).toEqual([
      43, 19, 20, 1,
    ]);
  });
});

describe('순서 → 오늘 읽을 분량 추천', () => {
  const nothingRead = () => false;

  it('성경순은 창세기부터', () => {
    const next = recommendNext(
      readingSequence(BIBLE_BOOKS, BIBLE_BOOKS, 'canonical'),
      nothingRead,
      3,
    );
    expect(next?.bookNameKo).toBe('창세기');
    expect(next?.startChapter).toBe(1);
  });

  it('신약 먼저는 마태복음부터', () => {
    const next = recommendNext(
      readingSequence(BIBLE_BOOKS, BIBLE_BOOKS, 'nt-first'),
      nothingRead,
      3,
    );
    expect(next?.bookNameKo).toBe('마태복음');
  });

  it('사용자 지정은 내가 맨 앞에 둔 권부터', () => {
    const next = recommendNext(
      readingSequence(BIBLE_BOOKS, BIBLE_BOOKS, 'custom', [43]),
      nothingRead,
      3,
    );
    expect(next?.bookNameKo).toBe('요한복음');
  });

  it('고른 범위 밖은 추천하지 않는다 — 시편·잠언 목표 + 신약 먼저', () => {
    const scope = pick(19, 20);
    const next = recommendNext(readingSequence(BIBLE_BOOKS, scope, 'nt-first'), nothingRead, 3);
    expect(next?.bookNameKo).toBe('시편');
  });

  it('앞 권을 다 읽으면 순서상 다음 권으로 넘어간다', () => {
    // 요한복음(43) 21장을 다 읽은 뒤, 사용자 지정 차례의 다음 권은 마태복음(40)
    const read = (book: number) => book === 43;
    const next = recommendNext(
      readingSequence(BIBLE_BOOKS, BIBLE_BOOKS, 'custom', [43, 40]),
      read,
      3,
    );
    expect(next?.bookNameKo).toBe('마태복음');
  });
});

describe('orderBooks — 공통', () => {
  it('받은 배열을 바꾸지 않는다', () => {
    const input = pick(40, 1, 20);
    const snapshot = orders(input);
    for (const order of READING_ORDERS) orderBooks(input, order);
    expect(orders(input)).toEqual(snapshot);
  });

  it('빈 목록은 빈 목록', () => {
    for (const order of READING_ORDERS) expect(orderBooks([], order)).toEqual([]);
    expect(orderBooks([], 'custom', [1, 2])).toEqual([]);
  });
});

describe('차례 안에서 자리 옮기기', () => {
  it('두 권을 맞바꾼다', () => {
    expect(swapBookOrders([1, 19, 40], 1, 19)).toEqual([19, 1, 40]);
    expect(swapBookOrders([1, 19, 40], 1, 40)).toEqual([40, 19, 1]);
  });

  it('맞바꿀 때 사이에 있는 권은 자리를 지킨다 — 범위 밖 권이 끼어 있어도 안전', () => {
    expect(swapBookOrders([1, 5, 19, 40], 1, 19)).toEqual([19, 5, 1, 40]);
  });

  it('목록에 없는 권이면 그대로', () => {
    expect(swapBookOrders([1, 19], 1, 66)).toEqual([1, 19]);
    expect(swapBookOrders([], 1, 2)).toEqual([]);
  });

  it('한 권을 맨 앞으로', () => {
    expect(moveBookOrderToFront([1, 19, 40], 40)).toEqual([40, 1, 19]);
  });

  it('이미 맨 앞이거나 없으면 그대로', () => {
    expect(moveBookOrderToFront([1, 19], 1)).toEqual([1, 19]);
    expect(moveBookOrderToFront([1, 19], 66)).toEqual([1, 19]);
    expect(moveBookOrderToFront([], 1)).toEqual([]);
  });

  it('받은 배열을 바꾸지 않는다', () => {
    const input = [1, 19, 40];
    swapBookOrders(input, 1, 40);
    moveBookOrderToFront(input, 40);
    expect(input).toEqual([1, 19, 40]);
  });
});

describe('neighborBooks (읽는 중에 앞뒤 권)', () => {
  // 읽기 화면은 권 하나짜리 페이저라 마지막 장에서 멈춰 있었다. 다음 권이 어디인지를
  // 읽기 순서에서 가져와야, 나훔을 다 읽으면 하박국으로 이어진다.
  const seq = (order: Parameters<typeof readingSequence>[2], ...wanted: number[]) =>
    readingSequence(BIBLE_BOOKS, pick(...wanted), order);

  it('차례 안에 있으면 그 차례의 앞뒤를 준다', () => {
    // 나훔(34) + 하박국(35)만 고른 목표
    const sequence = seq('canonical', 34, 35);
    const at = neighborBooks(sequence, BIBLE_BOOKS, 34);
    expect(at.prev).toBeNull();
    expect(at.next?.nameKo).toBe('하박국');
  });

  it('차례의 끝 권은 다음이 없다', () => {
    const sequence = seq('canonical', 34, 35);
    const at = neighborBooks(sequence, BIBLE_BOOKS, 35);
    expect(at.prev?.nameKo).toBe('나훔');
    expect(at.next).toBeNull();
  });

  it('차례가 한 권뿐이면 앞뒤가 둘 다 없다', () => {
    const at = neighborBooks(seq('canonical', 34), BIBLE_BOOKS, 34);
    expect(at.prev).toBeNull();
    expect(at.next).toBeNull();
  });

  it('정경이 아닌 차례도 그대로 따른다', () => {
    // 신약 먼저: 요한계시록(66) 다음은 창세기(1)
    const sequence = seq('nt-first', 1, 66);
    expect(neighborBooks(sequence, BIBLE_BOOKS, 66).next?.nameKo).toBe('창세기');
    expect(neighborBooks(sequence, BIBLE_BOOKS, 1).prev?.nameKo).toBe('요한계시록');
  });

  it('차례에 없는 권은 정경 순서의 앞뒤를 준다', () => {
    // 목표 밖의 권을 들춰 봐도 책에서 책으로 넘어갈 수 있어야 한다
    const sequence = seq('canonical', 34, 35);
    const at = neighborBooks(sequence, BIBLE_BOOKS, 31); // 오바댜
    expect(at.prev?.nameKo).toBe('아모스');
    expect(at.next?.nameKo).toBe('요나');
  });

  it('정경의 처음과 끝에서는 그쪽이 없다', () => {
    const sequence = seq('canonical', 34);
    expect(neighborBooks(sequence, BIBLE_BOOKS, 1).prev).toBeNull();
    expect(neighborBooks(sequence, BIBLE_BOOKS, 66).next).toBeNull();
  });

  it('모르는 권은 앞뒤가 둘 다 없다', () => {
    const at = neighborBooks(seq('canonical', 34), BIBLE_BOOKS, 999);
    expect(at.prev).toBeNull();
    expect(at.next).toBeNull();
  });
});
