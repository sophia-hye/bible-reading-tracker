// 읽음 키 집합 (Domain) — "이 회차에 읽은 장"을 화면이 쓰는 모양(Set<chapterKey>)으로 좁힌다.

import { chapterKey } from './chapterKey';
import type { ReadingLogEntry } from '../types/bible';

/** 한 회차에 읽음으로 표시된 장들 */
export function readKeysForCycle(entries: readonly ReadingLogEntry[], cycle: number): Set<string> {
  const keys = new Set<string>();
  for (const e of entries) {
    if (e.cycle === cycle && e.read) keys.add(chapterKey(e.bookOrder, e.chapter));
  }
  return keys;
}
