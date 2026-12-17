import { commonColor, verseAtY, versesBetween, type VerseBand } from './verseSelect';

const BANDS: VerseBand[] = [
  { verse: 1, top: 0, bottom: 50 },
  { verse: 2, top: 60, bottom: 90 },
  { verse: 3, top: 90, bottom: 200 },
];

describe('verseAtY — 위치를 절로 바꾼다', () => {
  it('띠 안이면 그 절이다', () => {
    expect(verseAtY(BANDS, 10)).toBe(1);
    expect(verseAtY(BANDS, 150)).toBe(3);
  });

  it('경계는 아래쪽 절의 것이다', () => {
    expect(verseAtY(BANDS, 90)).toBe(3);
  });

  it('띠 사이 여백은 가장 가까운 절로 본다 — 범위가 중간에 비면 안 된다', () => {
    expect(verseAtY(BANDS, 52)).toBe(1);
    expect(verseAtY(BANDS, 58)).toBe(2);
  });

  it('본문 위아래 밖이면 처음·마지막 절이다', () => {
    expect(verseAtY(BANDS, -40)).toBe(1);
    expect(verseAtY(BANDS, 900)).toBe(3);
  });

  it('잰 띠가 없으면 고를 절도 없다', () => {
    expect(verseAtY([], 10)).toBeNull();
  });
});

describe('versesBetween — 고른 범위', () => {
  it('한 절만 고르면 그 절뿐이다', () => {
    expect(versesBetween(3, 3)).toEqual([3]);
  });

  it('위로 끌어도 작은 수부터 센다', () => {
    expect(versesBetween(7, 4)).toEqual([4, 5, 6, 7]);
  });
});

describe('commonColor — 고른 절들의 공통 색', () => {
  const colors: Record<number, string> = { 1: 'yellow', 2: 'yellow', 3: 'blue' };
  const colorOf = (v: number) => colors[v];

  it('모두 같으면 그 색이다', () => {
    expect(commonColor([1, 2], colorOf)).toBe('yellow');
  });

  it('다르면 없는 것으로 본다', () => {
    expect(commonColor([1, 3], colorOf)).toBeNull();
  });

  it('하나라도 비어 있으면 없는 것으로 본다', () => {
    expect(commonColor([1, 9], colorOf)).toBeNull();
  });

  it('고른 절이 없으면 색도 없다', () => {
    expect(commonColor([], colorOf)).toBeNull();
  });
});
