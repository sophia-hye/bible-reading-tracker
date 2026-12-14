import { challengeProgress } from './challengeProgress';

const INPUT = { targetChapters: 260, days: 90, startedOn: '2026-12-01', startChapters: 500 };

describe('챌린지 진행', () => {
  it('첫날에는 아무것도 달성하지 않았다 — 이미 읽어 둔 장은 세지 않는다', () => {
    const v = challengeProgress(INPUT, 500, '2026-12-01');
    expect(v.read).toBe(0);
    expect(v.percent).toBe(0);
    expect(v.dayIndex).toBe(1);
    expect(v.daysLeft).toBe(90);
    expect(v.perDay).toBe(3);
  });

  it('기준선 뒤로 읽은 장만 센다', () => {
    const v = challengeProgress(INPUT, 560, '2026-12-14');
    expect(v.read).toBe(60);
    expect(v.dayIndex).toBe(14);
    expect(v.daysLeft).toBe(77);
  });

  it('제 몫만큼 읽었으면 따라가는 중이다', () => {
    // 14일째의 몫은 260 * 14 / 90 = 40.4장
    expect(challengeProgress(INPUT, 545, '2026-12-14').onTrack).toBe(true);
    expect(challengeProgress(INPUT, 520, '2026-12-14').onTrack).toBe(false);
  });

  it('다 읽으면 끝난 것이다 — 남은 몫은 0이다', () => {
    const v = challengeProgress(INPUT, 800, '2026-12-14');
    expect(v.read).toBe(260);
    expect(v.percent).toBe(1);
    expect(v.done).toBe(true);
    expect(v.perDay).toBe(0);
  });

  it('기간이 지나면 남은 날은 0이고 하루 몫을 더 늘리지 않는다', () => {
    const v = challengeProgress(INPUT, 600, '2027-06-01');
    expect(v.daysLeft).toBe(0);
    expect(v.dayIndex).toBe(90);
    expect(v.perDay).toBe(160);
    expect(v.done).toBe(false);
  });

  it('시작 전에 열어 봐도 첫날로 본다', () => {
    const v = challengeProgress(INPUT, 500, '2026-11-20');
    expect(v.dayIndex).toBe(1);
    expect(v.read).toBe(0);
  });

  it('날짜가 비어 있으면 오늘을 시작일로 본다', () => {
    const v = challengeProgress({ ...INPUT, startedOn: '' }, 500, '2026-12-14');
    expect(v.dayIndex).toBe(1);
    expect(v.daysLeft).toBe(90);
  });
});
