import { focusGenre, locksOutsideGoal } from './trackerFocus';

// 트래커가 그리는 순서(정경 순)를 줄인 모형
const BOOKS = [
  { order: 1, genre: '오경' },
  { order: 5, genre: '오경' },
  { order: 6, genre: '역사서' },
  { order: 19, genre: '시가서' },
  { order: 20, genre: '시가서' },
  { order: 40, genre: '복음서' },
];
const ALL = BOOKS.map((b) => b.order);

describe('focusGenre — 트래커를 열 때 어느 섹션을 올려 둘 것인가', () => {
  it('시편·잠언 목표면 시가서로 간다', () => {
    expect(focusGenre({ goalOrders: [19, 20], books: BOOKS })).toBe('시가서');
  });

  it('모세오경 목표면 오경으로 간다', () => {
    expect(focusGenre({ goalOrders: [1, 5], books: BOOKS })).toBe('오경');
  });

  it('여러 섹션에 걸치면 가장 앞 섹션으로 간다', () => {
    expect(focusGenre({ goalOrders: [20, 40], books: BOOKS })).toBe('시가서');
  });

  it('전체 목표면 올려 둘 곳이 없다 — 맨 위에서 시작한다', () => {
    expect(focusGenre({ goalOrders: ALL, books: BOOKS })).toBeNull();
  });

  it('목표가 비었으면 아무 데도 가지 않는다', () => {
    expect(focusGenre({ goalOrders: [], books: BOOKS })).toBeNull();
  });

  it('데이터에 없는 책만 담긴 목표도 아무 데도 가지 않는다', () => {
    expect(focusGenre({ goalOrders: [99], books: BOOKS })).toBeNull();
  });
});

describe('locksOutsideGoal — 목표 밖 책을 잠글 것인가', () => {
  it('부분 목표면 잠근다', () => {
    expect(locksOutsideGoal({ goalOrders: [19, 20], books: BOOKS })).toBe(true);
  });

  it('전체 목표면 잠그지 않는다', () => {
    expect(locksOutsideGoal({ goalOrders: ALL, books: BOOKS })).toBe(false);
  });

  it('목표가 비었으면 잠그지 않는다 — 전부 잠긴 트래커는 쓸 수 없다', () => {
    expect(locksOutsideGoal({ goalOrders: [], books: BOOKS })).toBe(false);
  });
});
