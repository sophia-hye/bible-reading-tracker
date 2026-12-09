import { chapterKey } from './chapterKey';
import { readKeysForCycle } from './readKeys';
import type { ReadingLogEntry } from '../types/bible';

const entries: ReadingLogEntry[] = [
  { bookOrder: 1, chapter: 1, cycle: 1, read: true },
  { bookOrder: 1, chapter: 2, cycle: 1, read: false },
  { bookOrder: 1, chapter: 3, cycle: 2, read: true },
];

describe('readKeysForCycle', () => {
  it('그 회차의 읽은 장만 담는다', () => {
    const keys = readKeysForCycle(entries, 1);
    expect([...keys]).toEqual([chapterKey(1, 1)]);
  });

  it('다른 회차는 섞이지 않는다', () => {
    expect([...readKeysForCycle(entries, 2)]).toEqual([chapterKey(1, 3)]);
  });

  it('기록이 없으면 빈 집합', () => {
    expect(readKeysForCycle([], 1).size).toBe(0);
  });
});
