// 그룹 진행과 리더보드 — 순수 함수 (Domain).
//
// 두 가지를 못박는다.
//   1. 진행은 **그룹에 들어온 뒤** 읽은 장으로만 센다(기준선 start_chapters).
//      기준선이 없으면 이미 천 장을 읽어 둔 사람이 들어오는 순간 달성으로 잡혀,
//      함께 읽는다는 말이 그 자리에서 무너진다.
//   2. 리더보드는 **이번 달**로 줄을 세운다. 누적으로 세우면 늦게 들어온 사람은
//      영원히 꼴찌이고, 그 줄은 격려가 아니라 체념을 만든다.

/** 서버가 돌려주는 멤버 한 줄 (brt_group_members) */
export interface GroupMemberStat {
  userId: string;
  nickname: string;
  role: string;
  /** 그룹에 들어온 그 시점의 누적 장수 */
  startChapters: number;
  chaptersTotal: number;
  chaptersMonth: number;
  streak: number;
  /**
   * 오늘 읽었는지. 순위를 쓰지 않는 그룹에서는 이것만 보여 준다 —
   * 그런 그룹에서는 위의 장 수들이 서버에서 0으로 온다(`0015`).
   */
  readToday: boolean;
  /** 서버가 찍은 가입 시각(ISO). 새로 들어온 사람을 알아보는 데 쓴다(0016) */
  joinedAt: string;
}

export interface MemberProgress {
  userId: string;
  nickname: string;
  role: string;
  /** 들어온 뒤 읽은 장 (목표에서 멈춘다) */
  chapters: number;
  /** 0~1 */
  percent: number;
  chaptersMonth: number;
  streak: number;
  readToday: boolean;
  joinedAt: string;
}

export interface GroupTotals {
  read: number;
  total: number;
  /** 0~1 */
  percent: number;
}

export interface LeaderboardRow {
  userId: string;
  nickname: string;
  chaptersMonth: number;
  /** 같은 수는 같은 등수, 그 뒤는 건너뛴다 */
  rank: number;
}

function sinceJoined(member: GroupMemberStat, goalChapters: number): number {
  const read = member.chaptersTotal - member.startChapters;
  if (!Number.isFinite(read) || read <= 0) return 0;
  // 기기 둘이 엇갈려 올리면 요약이 기준선보다 잠깐 뒤처진다 — 음수로 보여 주지 않는다
  return goalChapters > 0 ? Math.min(read, goalChapters) : read;
}

export function memberProgress(member: GroupMemberStat, goalChapters: number): MemberProgress {
  const chapters = sinceJoined(member, goalChapters);
  return {
    userId: member.userId,
    nickname: member.nickname,
    role: member.role,
    chapters,
    percent: goalChapters > 0 ? chapters / goalChapters : 0,
    chaptersMonth: Math.max(0, member.chaptersMonth),
    streak: Math.max(0, member.streak),
    readToday: member.readToday,
    joinedAt: member.joinedAt,
  };
}

/** 많이 읽은 사람이 위로 온다. 같은 수면 먼저 들어온 차례 그대로 둔다 */
export function groupMemberProgress(
  members: readonly GroupMemberStat[],
  goalChapters: number,
): MemberProgress[] {
  return members
    .map((m) => memberProgress(m, goalChapters))
    .sort((a, b) => b.chapters - a.chapters);
}

/** 그룹 합계 — 바닥에 사람 수만큼의 목표를 깐다 */
export function groupProgress(
  members: readonly GroupMemberStat[],
  goalChapters: number,
): GroupTotals {
  const read = members.reduce((sum, m) => sum + sinceJoined(m, goalChapters), 0);
  const total = Math.max(0, goalChapters) * members.length;
  return { read, total, percent: total > 0 ? read / total : 0 };
}

export function leaderboard(members: readonly GroupMemberStat[]): LeaderboardRow[] {
  const sorted = [...members].sort((a, b) => b.chaptersMonth - a.chaptersMonth);
  const rows: LeaderboardRow[] = [];
  let rank = 0;
  let previous: number | null = null;
  sorted.forEach((m, i) => {
    const chaptersMonth = Math.max(0, m.chaptersMonth);
    if (previous === null || chaptersMonth !== previous) rank = i + 1;
    previous = chaptersMonth;
    rows.push({ userId: m.userId, nickname: m.nickname, chaptersMonth, rank });
  });
  return rows;
}
