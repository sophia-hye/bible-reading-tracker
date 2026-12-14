import { FIRST_RECORD_YEAR, reportYears } from './reportYears';

describe('reportYears — 고를 수 있는 해', () => {
  it('최근부터 거슬러 준다', () => {
    expect(reportYears(2030, 3)).toEqual([2030, 2029, 2028]);
  });

  it('앱이 없던 해는 주지 않는다 — 읽지 않은 해처럼 보이면 안 된다', () => {
    expect(reportYears(2027, 3)).toEqual([2027, 2026]);
  });

  it('첫 해에는 그 해 하나뿐이다', () => {
    expect(reportYears(2026, 3)).toEqual([2026]);
  });

  it('시험 기간(2026)은 남겨 둔다 — 그때 쌓은 기록은 진짜다', () => {
    expect(reportYears(2028, 5)).toContain(FIRST_RECORD_YEAR);
    expect(reportYears(2028, 5)).not.toContain(2025);
  });

  it('기기 시계가 첫 해보다 앞서 있어도 빈 줄을 주지 않는다', () => {
    expect(reportYears(2024, 3)).toEqual([2024]);
  });

  it('거슬러 볼 해가 없으면 아무것도 주지 않는다', () => {
    expect(reportYears(2030, 0)).toEqual([]);
  });

  it('첫 해를 따로 줄 수도 있다 (시험용)', () => {
    expect(reportYears(2030, 10, 2028)).toEqual([2030, 2029, 2028]);
  });
});
