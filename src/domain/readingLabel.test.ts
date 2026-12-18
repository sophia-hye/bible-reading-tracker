import type { ReadRange } from './dayLog';
import { rangeLabel } from './readingLabel';

function range(partial: Partial<ReadRange>): ReadRange {
  return {
    bookOrder: 19,
    fromChapter: 1,
    fromVerse: null,
    toChapter: 1,
    toVerse: null,
    ...partial,
  };
}

describe('rangeLabel — 읽은 덩이를 한 줄로', () => {
  it('장 하나는 "시편 1편"', () => {
    expect(rangeLabel(range({}), '시편', 'ko')).toBe('시편 1편');
  });

  it('시편이 아니면 "장"으로 센다', () => {
    expect(rangeLabel(range({ bookOrder: 1 }), '창세기', 'ko')).toBe('창세기 1장');
  });

  it('이어진 장은 "시편 1~3편"', () => {
    expect(rangeLabel(range({ toChapter: 3 }), '시편', 'ko')).toBe('시편 1~3편');
  });

  it('절 하나는 "시편 1편 1절"', () => {
    expect(rangeLabel(range({ fromVerse: 1, toVerse: 1 }), '시편', 'ko')).toBe('시편 1편 1절');
  });

  it('한 장 안의 절은 "시편 1편 1~5절"', () => {
    expect(rangeLabel(range({ fromVerse: 1, toVerse: 5 }), '시편', 'ko')).toBe('시편 1편 1~5절');
  });

  it('장을 넘기면 "시편 1편 1절~2편 3절"', () => {
    expect(rangeLabel(range({ fromVerse: 1, toChapter: 2, toVerse: 3 }), '시편', 'ko')).toBe(
      '시편 1편 1절~2편 3절',
    );
  });

  it('영어는 장:절 표기를 쓴다', () => {
    expect(rangeLabel(range({ fromVerse: 1, toChapter: 2, toVerse: 3 }), 'Psalms', 'en')).toBe(
      'Psalms 1:1-2:3',
    );
    expect(rangeLabel(range({ toChapter: 3 }), 'Psalms', 'en')).toBe('Psalms 1-3');
  });
});
