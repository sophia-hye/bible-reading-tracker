import {
  GroupMemberStat,
  groupMemberProgress,
  groupProgress,
  leaderboard,
  memberProgress,
} from './groupProgress';

function member(over: Partial<GroupMemberStat>): GroupMemberStat {
  return {
    userId: 'u1',
    nickname: '지혜',
    role: 'member',
    startChapters: 0,
    chaptersTotal: 0,
    chaptersMonth: 0,
    streak: 0,
    readToday: false,
    joinedAt: '2026-01-01T00:00:00+00:00',
    ...over,
  };
}

describe('그룹 진행', () => {
  it('들어온 뒤 읽은 장만 센다 — 기준선 앞의 장은 달성이 아니다', () => {
    const p = memberProgress(member({ startChapters: 1000, chaptersTotal: 1120 }), 260);
    expect(p.chapters).toBe(120);
    expect(p.percent).toBeCloseTo(120 / 260);
  });

  it('목표를 넘겨도 100%에서 멈춘다', () => {
    const p = memberProgress(member({ startChapters: 0, chaptersTotal: 900 }), 260);
    expect(p.chapters).toBe(260);
    expect(p.percent).toBe(1);
  });

  it('요약이 기준선보다 뒤처져 있어도 음수가 되지 않는다', () => {
    // 기기 두 대가 엇갈려 올리면 잠깐 이런 상태가 된다
    const p = memberProgress(member({ startChapters: 100, chaptersTotal: 40 }), 260);
    expect(p.chapters).toBe(0);
    expect(p.percent).toBe(0);
  });

  it('목표가 0이면 나누지 않는다', () => {
    expect(memberProgress(member({ chaptersTotal: 10 }), 0).percent).toBe(0);
  });

  it('그룹 합계는 사람 수만큼의 목표를 바닥에 깐다', () => {
    const rows = [
      member({ userId: 'a', chaptersTotal: 100 }),
      member({ userId: 'b', chaptersTotal: 60 }),
    ];
    const g = groupProgress(rows, 260);
    expect(g.read).toBe(160);
    expect(g.total).toBe(520);
    expect(g.percent).toBeCloseTo(160 / 520);
  });

  it('아무도 없는 그룹은 0%다', () => {
    expect(groupProgress([], 260)).toEqual({ read: 0, total: 0, percent: 0 });
  });

  it('많이 읽은 사람이 위로 온다', () => {
    const rows = [
      member({ userId: 'a', nickname: '가', chaptersTotal: 10 }),
      member({ userId: 'b', nickname: '나', chaptersTotal: 90 }),
    ];
    expect(groupProgress(rows, 260).read).toBe(100);
    expect(groupMemberProgress(rows, 260).map((p) => p.nickname)).toEqual(['나', '가']);
  });
});

describe('리더보드', () => {
  it('이번 달 읽은 장으로 줄을 세운다', () => {
    const rows = leaderboard([
      member({ userId: 'a', nickname: '가', chaptersMonth: 12 }),
      member({ userId: 'b', nickname: '나', chaptersMonth: 40 }),
      member({ userId: 'c', nickname: '다', chaptersMonth: 25 }),
    ]);
    expect(rows.map((r) => r.nickname)).toEqual(['나', '다', '가']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it('같은 수는 같은 등수다 — 그 뒤는 건너뛴다', () => {
    const rows = leaderboard([
      member({ userId: 'a', chaptersMonth: 40 }),
      member({ userId: 'b', chaptersMonth: 40 }),
      member({ userId: 'c', chaptersMonth: 1 }),
    ]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3]);
  });

  it('한 장도 읽지 않은 사람도 줄에 남는다', () => {
    const rows = leaderboard([member({ userId: 'a', chaptersMonth: 0 })]);
    expect(rows).toEqual([{ userId: 'a', nickname: '지혜', chaptersMonth: 0, rank: 1 }]);
  });
});
