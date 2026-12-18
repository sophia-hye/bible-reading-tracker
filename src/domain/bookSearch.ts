// 책 이름 찾기 — 순수 함수 (Domain).
// 66권을 한 줄로 늘어놓으면 원하는 책까지 한참을 쓸어내려야 한다.

import { BibleBook } from '../types/bible';

/**
 * 이름으로 책을 걸러낸다 — 입력은 바꾸지 않는다.
 *
 * 한글 이름, 영문 이름, 약어 가운데 어느 하나라도 질의를 품으면 남긴다.
 * 쓰는 사람이 지금 어느 말로 보고 있든 떠오르는 대로 치게 하려는 것이다
 * (한글로 보면서 'john'이라고 칠 수도 있다).
 *
 * 질의가 비면 전부 돌려준다 - 걸러내기 칸이 비었을 때가 평소 상태다.
 */
export function filterBooks(books: readonly BibleBook[], query: string): BibleBook[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [...books];
  return books.filter((book) =>
    [book.nameKo, book.nameEn, book.abbr].some((name) => name.toLowerCase().includes(needle)),
  );
}
