import { BIBLE_BOOKS } from '../data/bibleData';
import {
  effectiveGoal,
  findGoalPreset,
  GOAL_PRESETS,
  goalBookOrders,
  goalChapterTotal,
  goalDeadline,
  goalProgress,
  legacyPlanToGoal,
  type ReadingGoal,
} from './goal';

const WHOLE: ReadingGoal = {
  kind: 'whole',
  preset: null,
  books: [],
  days: 365,
  startedOn: '2027-01-01',
};

function goal(patch: Partial<ReadingGoal>): ReadingGoal {
  return { ...WHOLE, ...patch };
}

/** 지정한 책의 장을 모두 읽은 것으로 보는 isRead */
function readWholeBooks(...orders: number[]) {
  const set = new Set(orders);
  return (bookOrder: number) => set.has(bookOrder);
}

describe('goalBookOrders', () => {
  it('전체 목표는 66권 전부다', () => {
    expect(goalBookOrders(WHOLE, BIBLE_BOOKS)).toHaveLength(66);
  });

  it('프리셋 목표는 프리셋이 정한 권만 담는다', () => {
    const orders = goalBookOrders(goal({ kind: 'preset', preset: 'psalms-proverbs' }), BIBLE_BOOKS);
    expect(orders).toEqual([19, 20]);
  });

  it('직접 고른 권은 정경 순서로 정렬하고 중복을 없앤다', () => {
    const orders = goalBookOrders(goal({ kind: 'books', books: [43, 1, 43, 19] }), BIBLE_BOOKS);
    expect(orders).toEqual([1, 19, 43]);
  });

  it('없는 권 번호는 버린다', () => {
    const orders = goalBookOrders(goal({ kind: 'books', books: [0, 1, 67, 99] }), BIBLE_BOOKS);
    expect(orders).toEqual([1]);
  });

  it('고른 권이 없으면 전체로 되돌린다 — 읽을 범위가 빈 목표는 뜻이 없다', () => {
    expect(goalBookOrders(goal({ kind: 'books', books: [] }), BIBLE_BOOKS)).toHaveLength(66);
    expect(goalBookOrders(goal({ kind: 'preset', preset: null }), BIBLE_BOOKS)).toHaveLength(66);
  });
});

describe('goalChapterTotal', () => {
  it('전체 목표는 1189장이다', () => {
    expect(goalChapterTotal(WHOLE, BIBLE_BOOKS)).toBe(1189);
  });

  it('시편·잠언은 150 + 31 = 181장이다', () => {
    expect(goalChapterTotal(goal({ kind: 'preset', preset: 'psalms-proverbs' }), BIBLE_BOOKS)).toBe(
      181,
    );
  });
});

describe('GOAL_PRESETS', () => {
  it('모든 프리셋의 권 번호가 실재한다', () => {
    const valid = new Set(BIBLE_BOOKS.map((b) => b.order));
    for (const preset of GOAL_PRESETS) {
      expect(preset.orders.length).toBeGreaterThan(0);
      for (const order of preset.orders) expect(valid.has(order)).toBe(true);
    }
  });

  it('시편·잠언 프리셋이 있다', () => {
    expect(findGoalPreset('psalms-proverbs')?.orders).toEqual([19, 20]);
  });

  it('없는 id는 null이다', () => {
    expect(findGoalPreset('nope')).toBeNull();
    expect(findGoalPreset(null)).toBeNull();
  });
});

describe('goalDeadline', () => {
  it('기간의 마지막 날을 돌려준다 — 시작일이 1일째다', () => {
    expect(goalDeadline(goal({ startedOn: '2027-01-01', days: 30 }))).toBe('2027-01-30');
    expect(goalDeadline(goal({ startedOn: '2027-01-01', days: 1 }))).toBe('2027-01-01');
  });

  it('달을 넘어가도 맞는다', () => {
    expect(goalDeadline(goal({ startedOn: '2027-02-20', days: 10 }))).toBe('2027-03-01');
  });
});

describe('goalProgress', () => {
  const psalmsGoal = goal({
    kind: 'preset',
    preset: 'psalms-proverbs',
    days: 30,
    startedOn: '2027-01-01',
  });

  it('시작한 날은 1일째이고 아직 읽은 것이 없다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2027-01-01');
    expect(p.totalChapters).toBe(181);
    expect(p.readChapters).toBe(0);
    expect(p.percent).toBe(0);
    expect(p.elapsedDays).toBe(1);
    expect(p.daysLeft).toBe(30);
    expect(p.done).toBe(false);
    expect(p.overdue).toBe(false);
  });

  it('목표 밖의 책을 읽어도 목표 진도에 들어가지 않는다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, readWholeBooks(1), '2027-01-01');
    expect(p.readChapters).toBe(0);
  });

  it('목표 안의 책을 읽으면 진도에 들어간다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, readWholeBooks(20), '2027-01-05');
    expect(p.readChapters).toBe(31);
    expect(p.percent).toBeCloseTo(31 / 181);
  });

  it('남은 장을 남은 날로 나눠 하루 분량을 올림한다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2027-01-01');
    expect(p.chaptersPerDay).toBe(Math.ceil(181 / 30));
  });

  it('지나간 날들의 몫을 기준으로 밀린 양을 센다 — 오늘 몫은 넣지 않는다', () => {
    // 10일째 / 30일 → 지나간 9일분 181 * 9/30 ≈ 54장을 읽었어야 한다
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2027-01-10');
    expect(p.expectedSoFar).toBe(Math.round((181 * 9) / 30));
    expect(p.behind).toBe(p.expectedSoFar);
  });

  it('목표를 세운 날에는 밀리지 않았다 — 첫인상이 빨간 경고가 되지 않게', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2027-01-01');
    expect(p.elapsedDays).toBe(1);
    expect(p.expectedSoFar).toBe(0);
    expect(p.behind).toBe(0);
  });

  it('앞서 읽고 있으면 밀린 양이 0이다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, readWholeBooks(19, 20), '2027-01-02');
    expect(p.behind).toBe(0);
  });

  it('다 읽으면 done이고 하루 분량은 0이다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, readWholeBooks(19, 20), '2027-01-10');
    expect(p.readChapters).toBe(181);
    expect(p.percent).toBe(1);
    expect(p.done).toBe(true);
    expect(p.chaptersPerDay).toBe(0);
    expect(p.overdue).toBe(false);
  });

  it('기간이 지나고 미완이면 overdue다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2027-02-15');
    expect(p.daysLeft).toBe(0);
    expect(p.overdue).toBe(true);
    expect(p.expectedSoFar).toBe(181);
  });

  it('기간이 지나도 다 읽었으면 overdue가 아니다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, readWholeBooks(19, 20), '2027-02-15');
    expect(p.overdue).toBe(false);
    expect(p.done).toBe(true);
  });

  it('시작일보다 이전 날짜는 1일째로 본다', () => {
    const p = goalProgress(psalmsGoal, BIBLE_BOOKS, () => false, '2026-12-25');
    expect(p.elapsedDays).toBe(1);
    expect(p.daysLeft).toBe(30);
  });

  it('시작일이 비어 있으면 오늘을 시작일로 본다', () => {
    const p = goalProgress(
      goal({ startedOn: '', days: 30 }),
      BIBLE_BOOKS,
      () => false,
      '2027-03-09',
    );
    expect(p.elapsedDays).toBe(1);
    expect(p.daysLeft).toBe(30);
  });

  it('기간이 0 이하면 하루 분량 계산이 깨지지 않는다', () => {
    const p = goalProgress(goal({ days: 0 }), BIBLE_BOOKS, () => false, '2027-01-01');
    expect(p.daysLeft).toBe(0);
    expect(Number.isFinite(p.chaptersPerDay)).toBe(true);
    expect(p.expectedSoFar).toBe(1189);
  });
});

describe('legacyPlanToGoal', () => {
  it('1년 통독은 전체 365일이다', () => {
    expect(legacyPlanToGoal({ planId: 'year-1' })).toEqual({
      kind: 'whole',
      preset: null,
      books: [],
      days: 365,
    });
  });

  it('90일 통독은 전체 90일이다', () => {
    expect(legacyPlanToGoal({ planId: 'days-90' })).toMatchObject({ kind: 'whole', days: 90 });
  });

  it('신약 90일은 신약 프리셋이 된다', () => {
    expect(legacyPlanToGoal({ planId: 'nt-90' })).toMatchObject({
      kind: 'preset',
      preset: 'nt',
      days: 90,
    });
  });

  it('시편·잠언 한 달은 해당 프리셋이 된다', () => {
    expect(legacyPlanToGoal({ planId: 'psalms-30' })).toMatchObject({
      kind: 'preset',
      preset: 'psalms-proverbs',
      days: 30,
    });
  });

  it('직접 설정은 시작~끝 권을 고른 목표가 된다', () => {
    expect(
      legacyPlanToGoal({
        planId: 'custom',
        customStartOrder: 19,
        customEndOrder: 21,
        customDays: 60,
      }),
    ).toEqual({
      kind: 'books',
      preset: null,
      books: [19, 20, 21],
      days: 60,
    });
  });

  it('끝 권이 시작 권보다 앞서면 범위를 비워 전체로 되돌아가게 한다', () => {
    const migrated = legacyPlanToGoal({
      planId: 'custom',
      customStartOrder: 40,
      customEndOrder: 2,
    });
    expect(migrated.books).toEqual([]);
    expect(goalBookOrders({ ...migrated, startedOn: '' }, BIBLE_BOOKS)).toHaveLength(66);
  });

  it('값이 없거나 이상해도 전체 365일로 떨어진다', () => {
    expect(legacyPlanToGoal({})).toMatchObject({ kind: 'whole', days: 365 });
    expect(legacyPlanToGoal({ planId: 42 })).toMatchObject({ kind: 'whole', days: 365 });
    expect(legacyPlanToGoal({ planId: 'custom', customDays: -5 })).toMatchObject({ days: 90 });
  });
});

describe('effectiveGoal', () => {
  const books: ReadingGoal = {
    kind: 'books',
    preset: null,
    books: [1, 2, 3],
    days: 90,
    startedOn: '2026-12-01',
  };

  it('leaves the goal alone for a premium user', () => {
    expect(effectiveGoal(books, true)).toBe(books);
  });

  it('falls back to the whole Bible for a free user', () => {
    expect(effectiveGoal(books, false)).toEqual({
      kind: 'whole',
      preset: null,
      books: [],
      days: 90,
      startedOn: '2026-12-01',
    });
  });

  it('keeps the period and start date — 기한이 밀리지 않는다', () => {
    const result = effectiveGoal(books, false);
    expect(result.days).toBe(90);
    expect(result.startedOn).toBe('2026-12-01');
  });

  it('does not touch the goals that stay free', () => {
    const whole: ReadingGoal = { kind: 'whole', preset: null, books: [], days: 365, startedOn: '' };
    const preset: ReadingGoal = {
      kind: 'preset',
      preset: 'nt',
      books: [],
      days: 90,
      startedOn: '',
    };
    expect(effectiveGoal(whole, false)).toBe(whole);
    expect(effectiveGoal(preset, false)).toBe(preset);
  });

  it('does not mutate the goal it is given', () => {
    const snapshot = JSON.stringify(books);
    effectiveGoal(books, false);
    expect(JSON.stringify(books)).toBe(snapshot);
  });
});
