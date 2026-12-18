// 진행률 계산 — 순수 함수 (Domain).
// 모든 진행률은 "현재 회차(current cycle)" 기준 (DM-6: cycle 미필터 시 100% 초과 버그).

import { BibleBook, LAST_OT_ORDER, ReadingLogEntry, TOTAL_CHAPTERS } from '../types/bible';
import { chapterKey } from './chapterKey';

export interface ProgressSummary {
  total: number;
  read: number;
  otRead: number;
  ntRead: number;
  /** 0..1 */
  percent: number;
}

function readKeysForCycle(entries: ReadingLogEntry[], cycle: number): Map<string, number> {
  // key -> bookOrder (read=true, 해당 cycle, 중복 제거)
  const map = new Map<string, number>();
  for (const e of entries) {
    if (e.cycle === cycle && e.read) {
      map.set(chapterKey(e.bookOrder, e.chapter), e.bookOrder);
    }
  }
  return map;
}

/** 현재 회차 기준 전체/구약/신약 진행률 */
export function progressSummary(entries: ReadingLogEntry[], cycle: number): ProgressSummary {
  const keys = readKeysForCycle(entries, cycle);
  let otRead = 0;
  let ntRead = 0;
  for (const bookOrder of keys.values()) {
    if (bookOrder <= LAST_OT_ORDER) otRead++;
    else ntRead++;
  }
  const read = keys.size;
  return {
    total: TOTAL_CHAPTERS,
    read,
    otRead,
    ntRead,
    percent: read / TOTAL_CHAPTERS,
  };
}

export interface BookProgress {
  bookOrder: number;
  read: number;
  total: number;
  percent: number;
}

/** 특정 책의 현재 회차 진행률 */
export function bookProgress(
  entries: ReadingLogEntry[],
  cycle: number,
  bookOrder: number,
  chapterCount: number,
): BookProgress {
  const keys = readKeysForCycle(entries, cycle);
  let read = 0;
  for (const bo of keys.values()) if (bo === bookOrder) read++;
  return {
    bookOrder,
    read,
    total: chapterCount,
    percent: chapterCount === 0 ? 0 : read / chapterCount,
  };
}

/**
 * 여러 책의 진도를 한 번에 센다.
 *
 * 전체보기는 66권을 한 화면에 그린다. 권마다 bookProgress를 부르면 읽은 기록 전체를
 * 66번 다시 훑는다 - 오래 읽어 기록이 쌓인 사람일수록 그 화면이 느려진다.
 * 여기서는 한 번만 훑고 권별로 나눈다.
 *
 * 한 장도 읽지 않은 책도 0으로 담아 돌려준다. 화면이 66권을 모두 그리므로,
 * 빠진 책이 있으면 그 줄만 진도가 비어 보인다.
 */
export function allBookProgress(
  entries: ReadingLogEntry[],
  cycle: number,
  books: readonly Pick<BibleBook, 'order' | 'chapterCount'>[],
): Map<number, BookProgress> {
  const read = new Map<number, number>();
  for (const bookOrder of readKeysForCycle(entries, cycle).values()) {
    read.set(bookOrder, (read.get(bookOrder) ?? 0) + 1);
  }

  const out = new Map<number, BookProgress>();
  for (const book of books) {
    const n = read.get(book.order) ?? 0;
    out.set(book.order, {
      bookOrder: book.order,
      read: n,
      total: book.chapterCount,
      percent: book.chapterCount === 0 ? 0 : n / book.chapterCount,
    });
  }
  return out;
}
