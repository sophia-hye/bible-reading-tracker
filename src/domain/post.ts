// 기도제목의 만료·아카이브·중보 규칙 - 순수 함수 (Domain). FR-33.
//
// 기도제목은 오래 쌓이면 목록이 못 쓰게 된다. 그래서 글마다 기간을 정하고, 지나면
// 목록에서 내린다(지우지는 않는다 - 아카이브다).
//
// 날짜는 'YYYY-MM-DD' 문자열이고 하루의 경계는 UTC다(day.ts와 같은 기준).

import { addDays } from './day';

/** 기도제목을 목록에 두는 기간 */
export type PrayerLife = 'none' | 'd7' | 'd30' | 'custom';

export const PRAYER_LIVES: readonly PrayerLife[] = ['none', 'd7', 'd30', 'custom'];

/** 직접 정할 수 있는 날수의 범위 */
const MIN_DAYS = 1;
const MAX_DAYS = 365;

export interface ExpiryInput {
  readonly life: PrayerLife;
  /** 글을 쓴 날 */
  readonly createdOn: string;
  /** `life`가 'custom'일 때의 날수 */
  readonly customDays?: number;
}

export interface PostTimes {
  /** 만료일. null이면 사라지지 않는다 */
  readonly expiresOn: string | null;
  /** 응답됐다고 표시한 날. null이면 아직 */
  readonly answeredOn: string | null;
}

export type PostStatus = 'open' | 'answered' | 'archived';

function days(life: PrayerLife, customDays?: number): number | null {
  switch (life) {
    case 'd7':
      return 7;
    case 'd30':
      return 30;
    case 'custom': {
      // 셀 수 없는 값으로 날짜를 지어내느니 만료를 두지 않는다
      if (customDays === undefined || !Number.isFinite(customDays)) return null;
      return Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.floor(customDays)));
    }
    default:
      // 'none' 및 알 수 없는 값
      return null;
  }
}

/** 글이 목록에서 내려가는 날. null이면 사라지지 않는다. */
export function expiresOn(input: ExpiryInput): string | null {
  const span = days(input.life, input.customDays);
  if (span === null) return null;

  const at = addDays(input.createdOn, span);
  // 날짜를 못 읽었으면 만료를 두지 않는다 - 엉뚱한 날에 치우는 것보다 낫다
  return at === '' ? null : at;
}

/**
 * 아카이브할 때가 됐는지.
 *
 * **만료일 당일까지는 보인다.** 하루 어긋나면 적어 둔 기간보다 하루 일찍 사라져, 7일로
 * 정한 기도제목이 6일만 올라와 있게 된다.
 */
export function isArchived(expires: string | null, today: string): boolean {
  if (expires === null || expires === '' || today === '') return false;
  // 둘 다 같은 모양의 ISO 날짜라 문자열 비교로 끝난다 (시간대가 끼어들 자리가 없다)
  return expires < today;
}

/**
 * 목록에서 어떻게 보일지.
 *
 * 아카이브가 응답됨보다 앞선다 - 응답 표시가 만료를 막으면 목록이 영영 줄지 않는다.
 */
export function postStatus(times: PostTimes, today: string): PostStatus {
  if (isArchived(times.expiresOn, today)) return 'archived';
  if (times.answeredOn !== null && times.answeredOn !== '') return 'answered';
  return 'open';
}

export interface Reaction {
  readonly userId: string;
  readonly kind: string;
}

/** 중보 리액션의 종류 이름 (서버와 같은 값) */
export const PRAY = 'pray';

/** 중보한 사람 수. 한 사람이 여러 번 눌러도 하나다. */
export function prayerCount(reactions: readonly Reaction[]): number {
  const people = new Set<string>();
  for (const reaction of reactions) {
    if (reaction.kind === PRAY) people.add(reaction.userId);
  }
  return people.size;
}

/** 내가 이 글에 중보를 눌렀는지. */
export function hasPrayed(reactions: readonly Reaction[], userId: string): boolean {
  return reactions.some((r) => r.kind === PRAY && r.userId === userId);
}
