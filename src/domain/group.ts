// 그룹과 챌린지의 모양 — 순수 타입과 작은 함수 (Domain).
//
// 서버가 돌려주는 줄을 앱이 쓰는 이름으로 못박아 둔다. 화면은 이 타입만 알고,
// 어느 백엔드가 뒤에 있는지는 모른다(src/services/remote.ts와 같은 규칙).

import type { BibleBook } from '../types/bible';
import { GOAL_PRESETS, goalChapterTotal } from './goal';

/** 그룹 목표 범위 — 'whole' 또는 GOAL_PRESETS의 id */
export type GroupGoalKind = string;

export interface GroupSummary {
  id: string;
  name: string;
  inviteCode: string;
  goalKind: GroupGoalKind;
  goalChapters: number;
  /** 기간(일). 기간을 걸지 않은 그룹은 null */
  goalDays: number | null;
  startedOn: string;
  /** 'owner' | 'member' — 내 자리 */
  role: string;
  /** 이 그룹에서 보이는 내 이름 */
  nickname: string;
  memberCount: number;
  /** 멤버들이 들어온 뒤 읽은 장의 합 */
  readChapters: number;
  /** goalChapters × 멤버 수 */
  totalChapters: number;
  /**
   * 이 그룹이 순위를 쓰는지. 만들 때 정하고 바뀌지 않는다.
   *
   * 끄면 리더보드를 보여 주지 않는다. 읽은 장 수는 전과 같이 명단에 보인다 -
   * 가리는 것이 아니라 줄을 세우지 않는 것이다.
   */
  showRanking: boolean;
}

export interface ChallengeSummary {
  id: string;
  title: string;
  preset: string;
  targetChapters: number;
  days: number;
  startedOn: string;
  memberCount: number;
  joined: boolean;
  /** 내가 참여한 그 시점의 누적 장수. 참여 전이면 0 */
  startChapters: number;
}

export interface CreateGroupInput {
  name: string;
  nickname: string;
  goalKind: GroupGoalKind;
  goalChapters: number;
  goalDays: number | null;
  showRanking: boolean;
}

export interface CreateChallengeInput {
  groupId: string;
  title: string;
  preset: string;
  targetChapters: number;
  days: number;
}

/** 고를 수 있는 그룹 목표 범위 (전체가 먼저) */
export const GROUP_GOAL_KINDS: readonly GroupGoalKind[] = [
  'whole',
  ...GOAL_PRESETS.map((p) => p.id),
];

/**
 * 범위의 장 수. 성경 데이터를 두 벌로 두지 않으려고 목표 도메인을 그대로 쓴다 —
 * 서버에는 이 수를 풀어서 넘긴다(goal_chapters).
 */
export function goalChaptersFor(kind: GroupGoalKind, books: BibleBook[]): number {
  const goal = {
    kind: kind === 'whole' ? ('whole' as const) : ('preset' as const),
    preset: kind === 'whole' ? null : kind,
    books: [],
    days: 1,
    startedOn: '',
  };
  return goalChapterTotal(goal, books);
}

/** 그룹에서 바로 걸 수 있는 챌린지 — 장 수는 범위에서 풀어 쓴다 */
export const CHALLENGE_PRESETS: readonly { key: string; goalKind: GroupGoalKind; days: number }[] =
  [
    { key: 'year', goalKind: 'whole', days: 365 },
    { key: 'nt90', goalKind: 'nt', days: 90 },
    { key: 'psalms', goalKind: 'psalms-proverbs', days: 30 },
  ];
