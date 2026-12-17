// 그룹에 새로 들어온 사람 추리기 — 순수 함수 (Domain).
//
// 교회 그룹에서는 누가 새로 왔는지가 환영할 거리다. 그래서 명단에 표를 붙인다.
//
// **기기 시계를 쓰지 않는다.** "언제 마지막으로 봤는가"를 기기 시각으로 적어 두면, 시계가
// 조금만 어긋나도 이미 본 사람이 다시 새 사람이 되거나 새 사람이 묻힌다. 대신 **그때 명단에서
// 가장 나중이던 가입 시각**을 적어 둔다. 가입 시각은 전부 서버가 찍은 것이라 한 자 위에서
// 견주게 되고, 기기가 몇 시라고 믿든 상관이 없다.

export interface JoinedMember {
  userId: string;
  /** 서버가 찍은 가입 시각(ISO). 서버가 안 주면 빈 값 */
  joinedAt: string;
}

function instantOf(iso: string): number | null {
  if (iso === '') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * 명단에서 가장 나중인 가입 시각. 아무도 없거나 전부 읽을 수 없으면 빈 값.
 *
 * 다음에 올 때 "여기까지는 봤다"는 자리로 쓴다.
 */
export function latestJoin(members: readonly JoinedMember[]): string {
  let best = '';
  let bestAt = -Infinity;
  for (const member of members) {
    const at = instantOf(member.joinedAt);
    if (at === null) continue;
    if (at > bestAt) {
      bestAt = at;
      best = member.joinedAt;
    }
  }
  return best;
}

/**
 * `seenUntil` 뒤에 들어온 사람들의 userId를, 들어온 순서대로.
 *
 * - `seenUntil`이 빈 값이면 **아무도 새 사람이 아니다**. 그룹에 처음 들어가 명단을 열었는데
 *   전부 '새로'가 붙어 있으면 알림이 아니라 소음이다.
 * - 같은 시각은 이미 본 것으로 본다.
 * - 나는 빼둔다. 내가 들어온 것을 나에게 알릴 이유가 없다.
 * - 읽을 수 없는 가입 시각은 거른다. 모르는 값으로 "새로 왔다"고 말하지 않는다.
 */
export function newMemberIds(
  members: readonly JoinedMember[],
  seenUntil: string,
  me: string,
): string[] {
  const since = instantOf(seenUntil);
  if (since === null) return [];

  return members
    .filter((member) => member.userId !== me)
    .map((member) => ({ member, at: instantOf(member.joinedAt) }))
    .filter((row): row is { member: JoinedMember; at: number } => row.at !== null && row.at > since)
    .sort((a, b) => a.at - b.at)
    .map((row) => row.member.userId);
}
