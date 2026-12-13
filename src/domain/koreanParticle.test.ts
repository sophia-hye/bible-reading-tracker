import { objectParticle } from './koreanParticle';

describe('objectParticle — 을/를을 끝 글자에 맞춘다', () => {
  it('받침이 있으면 을', () => {
    expect(objectParticle('위젯')).toBe('을');
    expect(objectParticle('말씀')).toBe('을');
  });

  it('받침이 없으면 를', () => {
    // 고치려고 만든 바로 그 경우다 — "광고을"이라고 적혀 있었다
    expect(objectParticle('광고')).toBe('를');
    expect(objectParticle('스토어')).toBe('를');
  });

  it('한글이 아닌 끝 글자는 를로 둔다 — 읽는 방식을 알 수 없다', () => {
    expect(objectParticle('SDK')).toBe('를');
    expect(objectParticle('')).toBe('를');
  });

  it('받침이 ㄹ이어도 을이다', () => {
    expect(objectParticle('하늘')).toBe('을');
  });
});
