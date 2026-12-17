import { BIBLE_BOOKS } from '../data/bibleData';
import { filterBooks } from './bookSearch';
import { TOTAL_BOOKS } from '../types/bible';

const names = (books: { nameKo: string }[]) => books.map((b) => b.nameKo);

describe('filterBooks', () => {
  it('빈 질의는 66권을 그대로 돌려준다', () => {
    expect(filterBooks(BIBLE_BOOKS, '')).toHaveLength(TOTAL_BOOKS);
    expect(filterBooks(BIBLE_BOOKS, '   ')).toHaveLength(TOTAL_BOOKS);
  });

  it('한글 이름의 일부로 찾는다', () => {
    expect(names(filterBooks(BIBLE_BOOKS, '나훔'))).toEqual(['나훔']);
    // '요한'은 복음서와 서신, 계시록까지 걸린다
    expect(names(filterBooks(BIBLE_BOOKS, '요한'))).toContain('요한복음');
    expect(names(filterBooks(BIBLE_BOOKS, '요한'))).toContain('요한일서');
  });

  it('영문 이름으로 찾고 대소문자는 가리지 않는다', () => {
    expect(names(filterBooks(BIBLE_BOOKS, 'nahum'))).toEqual(['나훔']);
    expect(names(filterBooks(BIBLE_BOOKS, 'NAHUM'))).toEqual(['나훔']);
    expect(names(filterBooks(BIBLE_BOOKS, 'Genesis'))).toEqual(['창세기']);
  });

  it('약어로도 찾는다', () => {
    expect(names(filterBooks(BIBLE_BOOKS, 'Nah'))).toContain('나훔');
  });

  it('앞뒤 공백은 떼고 본다', () => {
    expect(names(filterBooks(BIBLE_BOOKS, '  나훔  '))).toEqual(['나훔']);
  });

  it('없는 말이면 빈 목록', () => {
    expect(filterBooks(BIBLE_BOOKS, '없는책이름')).toEqual([]);
  });

  it('찾은 것들은 정경 순서를 지킨다', () => {
    const got = filterBooks(BIBLE_BOOKS, '요한');
    const orders = got.map((b) => b.order);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
  });

  it('입력을 바꾸지 않는다', () => {
    const before = [...BIBLE_BOOKS];
    filterBooks(BIBLE_BOOKS, '나훔');
    expect(BIBLE_BOOKS).toEqual(before);
  });
});
