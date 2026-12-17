import { isChapterComplete } from './chapterCompletion';

describe('isChapterComplete', () => {
  it('기준을 채우면 완독이다', () => {
    expect(isChapterComplete(36, 36)).toBe(true);
  });

  it('기준보다 적으면 미완독이다', () => {
    expect(isChapterComplete(35, 36)).toBe(false);
    expect(isChapterComplete(0, 36)).toBe(false);
  });

  it('기준보다 많이 읽어도 완독이다 — 역본에 따라 절 수가 더 많을 수 있다', () => {
    expect(isChapterComplete(37, 36)).toBe(true);
  });

  it('기준이 0 이하면 판정 근거가 없어 미완독이다', () => {
    expect(isChapterComplete(0, 0)).toBe(false);
    expect(isChapterComplete(10, 0)).toBe(false);
    expect(isChapterComplete(10, -1)).toBe(false);
  });
});
