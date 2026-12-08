import { addDays, weekDates } from './week';

describe('addDays', () => {
  it('날짜를 더한다', () => {
    expect(addDays('2026-12-08', 1)).toBe('2026-12-09');
    expect(addDays('2026-12-08', -1)).toBe('2026-12-07');
    expect(addDays('2026-12-08', 0)).toBe('2026-12-08');
  });

  it('달과 해를 넘어간다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('윤년 2월을 지난다', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
  });
});

describe('weekDates — 월요일부터 7일', () => {
  it('화요일을 주면 그 주 월요일부터 일요일까지', () => {
    // 2026-12-08은 화요일
    expect(weekDates('2026-12-08')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it('일요일은 그 주의 마지막 칸이다 — 일요일에 주가 넘어가 보이면 안 된다', () => {
    const week = weekDates('2026-12-13'); // 일요일
    expect(week[0]).toBe('2026-12-07');
    expect(week[6]).toBe('2026-12-13');
  });

  it('월요일을 주면 그 날이 첫 칸', () => {
    expect(weekDates('2026-12-07')[0]).toBe('2026-12-07');
  });

  it('항상 7일이고 하루씩 이어진다', () => {
    for (const day of ['2026-01-01', '2026-02-28', '2026-12-31', '2028-02-29']) {
      const week = weekDates(day);
      expect(week).toHaveLength(7);
      for (let i = 1; i < week.length; i += 1) {
        expect(week[i]).toBe(addDays(week[i - 1]!, 1));
      }
      expect(week).toContain(day);
    }
  });
});
