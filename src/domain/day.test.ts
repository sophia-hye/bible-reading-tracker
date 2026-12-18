// 날짜 계산 - 세 군데에 흩어져 있던 것을 모은 자리.

import { addDays, daysBetween } from './day';

describe('addDays', () => {
  it('하루를 더한다', () => {
    expect(addDays('2026-12-17', 1)).toBe('2026-12-18');
  });

  it('하루를 뺀다', () => {
    expect(addDays('2026-12-17', -1)).toBe('2026-12-16');
  });

  it('0을 더하면 그대로다', () => {
    expect(addDays('2026-12-17', 0)).toBe('2026-12-17');
  });

  it('달을 넘어간다', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
  });

  it('해를 넘어간다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('윤년 2월 29일을 안다', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('서머타임이 있는 날도 하루는 하루다', () => {
    // UTC 자정으로만 계산하므로 지역 시간대의 1시간 점프에 흔들리지 않는다
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });

  it('잘못된 날짜에는 빈 문자열을 준다', () => {
    // NaN 날짜로 toISOString을 부르면 예외가 난다 - 터뜨리지 않는다
    expect(addDays('없는날짜', 1)).toBe('');
  });
});

describe('daysBetween', () => {
  it('같은 날은 0이다', () => {
    expect(daysBetween('2026-12-17', '2026-12-17')).toBe(0);
  });

  it('앞으로 간 날을 센다', () => {
    expect(daysBetween('2026-12-17', '2026-12-24')).toBe(7);
  });

  it('거꾸로 가면 음수다', () => {
    expect(daysBetween('2026-12-24', '2026-12-17')).toBe(-7);
  });

  it('해를 넘어서도 센다', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('잘못된 날짜에는 0을 준다', () => {
    // NaN이 새어 나가면 부르는 쪽의 비교가 조용히 전부 거짓이 된다
    expect(daysBetween('없는날짜', '2026-12-17')).toBe(0);
    expect(daysBetween('2026-12-17', '없는날짜')).toBe(0);
  });
});
