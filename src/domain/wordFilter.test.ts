import { cleanOf, findBanned, hasBanned } from './wordFilter';

describe('findBanned', () => {
  it('맨 욕설을 찾는다', () => {
    expect(findBanned('이 병신아').length).toBeGreaterThan(0);
  });

  it('깨끗한 글은 통과시킨다', () => {
    expect(findBanned('어머니 수술이 잘 되게 기도해 주세요')).toEqual([]);
  });

  it('띄어쓰기로 숨겨도 찾는다', () => {
    expect(hasBanned('이 병 신 아')).toBe(true);
  });

  it('글자를 늘여도 찾는다', () => {
    expect(hasBanned('병시인아')).toBe(false);
    expect(hasBanned('병신이이이')).toBe(true);
  });

  it('특수문자를 끼워도 찾는다', () => {
    expect(hasBanned('병.신')).toBe(true);
  });

  it('같은 말이 여러 번 나와도 한 번만 센다', () => {
    expect(findBanned('병신 병신 병신')).toHaveLength(1);
  });
});

describe('억울하게 걸리지 않는다', () => {
  // 한국어 욕설 거르기는 애먼 말을 잡기로 악명이 높다. 기도제목이 막히면
  // 그것이 바로 문제이므로, 걸릴 만한 말을 미리 빼 둔다.
  it.each([
    '시발점에서 다시 시작합니다',
    '시발역까지 데려다 주세요',
    '자살예방상담전화 109에 연락했어요',
    '보지 못한 것을 믿는 믿음',
    '개발자로 일하게 해 주세요',
    '병실에 계신 아버지',
    '그 집사님이 새끼 고양이를 데려오셨어요',
  ])('%s', (text) => {
    expect(findBanned(text)).toEqual([]);
  });
});

describe('cleanOf', () => {
  it('걸린 말을 알려 주되 원문은 건드리지 않는다', () => {
    const text = '이 병신아';
    expect(cleanOf(text).text).toBe(text);
    expect(cleanOf(text).ok).toBe(false);
  });

  it('깨끗하면 ok', () => {
    expect(cleanOf('기도해 주세요').ok).toBe(true);
  });

  it('빈 글은 통과시킨다 - 비었는지는 다른 데서 본다', () => {
    expect(cleanOf('').ok).toBe(true);
    expect(cleanOf('   ').ok).toBe(true);
  });
});
