import { buildReadingStat, monthKey } from './readingStat';

const DAYS = [
  { date: '2026-10-30', chapters: 4 },
  { date: '2026-12-01', chapters: 3 },
  { date: '2026-12-14', chapters: 5 },
];

describe('내가 올리는 요약', () => {
  it('달 열쇠는 앞 일곱 자리다', () => {
    expect(monthKey('2026-12-14')).toBe('2026-12');
    expect(monthKey('')).toBe('');
  });

  it('누적과 이번 달을 따로 센다', () => {
    const stat = buildReadingStat(DAYS, 7, '2026-12-14');
    expect(stat.chaptersTotal).toBe(12);
    expect(stat.chaptersMonth).toBe(8);
    expect(stat.month).toBe('2026-12');
    expect(stat.streak).toBe(7);
  });

  it('달이 바뀌면 이번 달은 0부터 — 지난달 숫자를 들고 가지 않는다', () => {
    const stat = buildReadingStat(DAYS, 0, '2027-01-02');
    expect(stat.chaptersTotal).toBe(12);
    expect(stat.chaptersMonth).toBe(0);
    expect(stat.month).toBe('2027-01');
  });

  it('음수와 이상한 날짜는 세지 않는다', () => {
    const stat = buildReadingStat(
      [
        { date: '2026-12-14', chapters: -3 },
        { date: '엉터리', chapters: 5 },
        { date: '2026-12-14', chapters: 2 },
      ],
      -1,
      '2026-12-14',
    );
    expect(stat.chaptersTotal).toBe(2);
    expect(stat.chaptersMonth).toBe(2);
    expect(stat.streak).toBe(0);
  });

  it('읽은 날이 없으면 모두 0이다', () => {
    expect(buildReadingStat([], 0, '2026-12-14')).toEqual({
      chaptersTotal: 0,
      chaptersMonth: 0,
      month: '2026-12',
      streak: 0,
    });
  });
});
