import { daysInMonth, monthGrid, monthOf, shiftMonth } from './monthGrid';

describe('monthGrid — 달력 칸 배치', () => {
  it('2026년 12월은 화요일에 시작한다 — 앞에 빈칸 두 개', () => {
    const weeks = monthGrid('2026-12');
    expect(weeks[0]!.slice(0, 3)).toEqual([null, null, '2026-12-01']);
  });

  it('모든 주는 일곱 칸이다', () => {
    for (const week of monthGrid('2026-12')) expect(week).toHaveLength(7);
  });

  it('그 달의 날짜를 하나도 빠뜨리지 않는다', () => {
    const dates = monthGrid('2026-02')
      .flat()
      .filter((d) => d !== null);
    expect(dates).toHaveLength(28);
    expect(dates[0]).toBe('2026-02-01');
    expect(dates[27]).toBe('2026-02-28');
  });

  it('윤년 2월은 29일까지다', () => {
    expect(daysInMonth('2028-02')).toBe(29);
  });

  it('다른 달 날짜를 채워 넣지 않는다', () => {
    const weeks = monthGrid('2026-12');
    const last = weeks[weeks.length - 1]!;
    expect(last.every((d) => d === null || d.startsWith('2026-12'))).toBe(true);
  });
});

describe('shiftMonth — 달 넘기기', () => {
  it('해를 넘어간다', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('여러 달을 한 번에 옮긴다', () => {
    expect(shiftMonth('2026-12', -3)).toBe('2026-09');
  });

  it('날짜에서 달을 뽑는다', () => {
    expect(monthOf('2026-12-14')).toBe('2026-12');
  });
});
