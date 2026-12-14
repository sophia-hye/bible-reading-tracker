import {
  completedCycles,
  completedPassesInRange,
  currentCycle,
  defaultMissionTarget,
  depthByChapter,
  depthToInkStep,
  mergeDepthMaps,
  isCycleComplete,
  MISSION_LADDER,
  nextMission,
} from './cycle';
import { ReadingLogEntry, TOTAL_CHAPTERS } from '../types/bible';
import { BIBLE_BOOKS } from '../data/bibleData';
import { chapterKey } from './chapterKey';

/** 한 회차 전체(1,189장) read 엔트리 생성 */
function fullCycle(cycle: number): ReadingLogEntry[] {
  const entries: ReadingLogEntry[] = [];
  for (const b of BIBLE_BOOKS) {
    for (let ch = 1; ch <= b.chapterCount; ch++) {
      entries.push({ bookOrder: b.order, chapter: ch, cycle, read: true });
    }
  }
  return entries;
}

describe('cycle completion', () => {
  it('isCycleComplete needs all 1189 chapters', () => {
    expect(isCycleComplete(TOTAL_CHAPTERS)).toBe(true);
    expect(isCycleComplete(TOTAL_CHAPTERS - 1)).toBe(false);
  });

  it('counts completed cycles and derives current cycle', () => {
    const entries = [...fullCycle(1), ...fullCycle(2)];
    entries.push({ bookOrder: 1, chapter: 1, cycle: 3, read: true }); // partial cycle 3
    expect(completedCycles(entries)).toBe(2);
    expect(currentCycle(entries)).toBe(3);
  });

  it('a fresh user has 0 completed, current cycle 1', () => {
    expect(completedCycles([])).toBe(0);
    expect(currentCycle([])).toBe(1);
  });
});

describe('depth (누적 회독 깊이)', () => {
  it('counts distinct cycles a chapter was read', () => {
    const entries: ReadingLogEntry[] = [
      { bookOrder: 1, chapter: 1, cycle: 1, read: true },
      { bookOrder: 1, chapter: 1, cycle: 2, read: true },
      { bookOrder: 1, chapter: 2, cycle: 1, read: true },
    ];
    const depth = depthByChapter(entries);
    expect(depth.get(chapterKey(1, 1))).toBe(2);
    expect(depth.get(chapterKey(1, 2))).toBe(1);
  });

  it('mergeDepthMaps: 역본별 깊이를 더한다 — 같은 장을 두 역본으로 읽으면 두 번이다', () => {
    const krv = depthByChapter([
      { bookOrder: 1, chapter: 1, cycle: 1, read: true },
      { bookOrder: 1, chapter: 2, cycle: 1, read: true },
    ]);
    const web = depthByChapter([{ bookOrder: 1, chapter: 1, cycle: 1, read: true }]);

    const merged = mergeDepthMaps([krv, web]);
    expect(merged.get(chapterKey(1, 1))).toBe(2);
    expect(merged.get(chapterKey(1, 2))).toBe(1);
  });

  it('mergeDepthMaps: 입력 맵을 바꾸지 않는다', () => {
    const krv = new Map([[chapterKey(1, 1), 1]]);
    mergeDepthMaps([krv, new Map([[chapterKey(1, 1), 1]])]);
    expect(krv.get(chapterKey(1, 1))).toBe(1);
  });

  it('mergeDepthMaps: 빈 입력은 빈 맵', () => {
    expect(mergeDepthMaps([]).size).toBe(0);
  });

  it('depthToInkStep maps depth to ink steps', () => {
    expect(depthToInkStep(0, 5)).toBe(0);
    expect(depthToInkStep(5, 5)).toBe(4);
    expect(depthToInkStep(3, 6, 4)).toBeGreaterThan(0);
  });
});

describe('mission ladder (고정 + 커스텀)', () => {
  it('first mission is 1독', () => {
    expect(MISSION_LADDER[0]).toBe(1);
    expect(nextMission(0)).toBe(1);
  });

  it('after 1독 the next ladder goal is 3', () => {
    expect(nextMission(1)).toBe(3);
  });

  it('custom target can be closer than ladder', () => {
    expect(nextMission(1, [2])).toBe(2);
  });

  it('returns null when ladder exhausted and no custom target', () => {
    expect(nextMission(100)).toBeNull();
  });

  it('defaultMissionTarget: during 1독(cycle 1) → 3', () => {
    expect(defaultMissionTarget(1)).toBe(3);
    expect(defaultMissionTarget(3)).toBe(5);
    expect(defaultMissionTarget(4)).toBe(5);
    expect(defaultMissionTarget(100)).toBeNull();
  });
});

describe('completedPassesInRange — 범위 기준 회차 승급 (FR-59)', () => {
  const psalmsProverbs = new Set(['19:1', '19:2', '20:1']);

  function entry(cycle: number, key: string, read = true): ReadingLogEntry {
    const [bookOrder, chapter] = key.split(':').map(Number);
    return {
      userId: 'u',
      version: 'krv',
      cycle,
      bookOrder: bookOrder!,
      chapter: chapter!,
      read,
      readAt: '2026-12-14T00:00:00Z',
      updatedAt: '2026-12-14T00:00:00Z',
    } as ReadingLogEntry;
  }

  it('범위를 다 읽은 회차만 센다', () => {
    const entries = [entry(1, '19:1'), entry(1, '19:2'), entry(1, '20:1')];
    expect(completedPassesInRange(entries, psalmsProverbs)).toBe(1);
  });

  it('한 장이 비면 그 회차는 세지 않는다', () => {
    const entries = [entry(1, '19:1'), entry(1, '19:2')];
    expect(completedPassesInRange(entries, psalmsProverbs)).toBe(0);
  });

  it('회차마다 따로 센다 — 두 바퀴를 돌았으면 2다', () => {
    const entries = [
      entry(1, '19:1'),
      entry(1, '19:2'),
      entry(1, '20:1'),
      entry(2, '19:1'),
      entry(2, '19:2'),
      entry(2, '20:1'),
    ];
    expect(completedPassesInRange(entries, psalmsProverbs)).toBe(2);
  });

  it('범위 밖을 아무리 읽어도 승급하지 않는다', () => {
    const entries = [entry(1, '1:1'), entry(1, '1:2'), entry(1, '19:1')];
    expect(completedPassesInRange(entries, psalmsProverbs)).toBe(0);
  });

  it('해제한 장은 읽은 것이 아니다', () => {
    const entries = [entry(1, '19:1'), entry(1, '19:2'), entry(1, '20:1', false)];
    expect(completedPassesInRange(entries, psalmsProverbs)).toBe(0);
  });

  it('빈 범위는 승급시키지 않는다 — 끝없이 오르는 길을 막는다', () => {
    const entries = [entry(1, '19:1')];
    expect(completedPassesInRange(entries, new Set())).toBe(0);
  });
});
