// 차단 - 순수 함수 (Domain). FR-38.
//
// Apple 심사지침 1.2는 UGC가 있는 앱에 "악성 사용자를 서비스에서 차단하는 수단"을
// 예외 없이 요구한다. Google Play는 1:1 기능(DM·태그·멘션)이 있을 때만 요구하므로
// 지금 이 앱에는 해당이 없지만, 두 스토어에 같은 앱을 내므로 애플 쪽에 맞춘다.
// (댓글·멘션(FR-35)을 만들면 Google에서도 필수가 된다.)
//
// **차단은 양쪽을 끊는다.** 내가 그 사람 글을 못 보는 것만으로는 모자라다 - 괴롭히는
// 사람이 내 기도제목을 계속 읽을 수 있다면 그게 바로 문제이기 때문이다. 그래서 거르는
// 일은 서버가 한다(0021). 여기 있는 것은 화면이 곧바로 반응하게 하는 거울이다 -
// 차단하고 목록을 다시 받아 올 때까지 그 사람 글이 남아 있으면 안 된다.
//
// 신고(src/domain/report.ts)와는 다른 일이다. 신고는 운영자에게 알리는 것이고
// 차단은 내 눈앞에서 끊는 것이다. 신고하지 않고 차단만 할 수도 있다.

import { isReportable } from './report';

/**
 * 감추기 자루에 넣을 열쇠.
 *
 * 신고가 쓰는 것과 같은 모양이다('user:<id>'). 한 자루로 거르면 화면은 "왜 안 보이는지"를
 * 따질 필요가 없다 - 신고해서든 차단해서든 안 보이는 것은 같다.
 */
export function blockedKey(userId: string): string {
  return `user:${userId}`;
}

/** 차단한 사람들을 열쇠 자루로 */
export function hiddenKeysOf(blockedIds: readonly string[]): ReadonlySet<string> {
  return new Set(blockedIds.map(blockedKey));
}

/**
 * 신고로 감춘 것에 차단한 사람을 더한다.
 *
 * 새 자루를 만든다 - 스토어가 같은 자루를 들고 있어서 제자리에서 고치면 zustand가
 * 바뀐 줄 모르고 화면을 다시 그리지 않는다.
 */
export function withBlocks(
  hidden: ReadonlySet<string>,
  blockedIds: readonly string[],
): ReadonlySet<string> {
  return new Set([...hidden, ...blockedIds.map(blockedKey)]);
}

/**
 * 차단 단추를 보여 줄 자리인가.
 *
 * 신고와 판정이 같다 - 나를 차단할 수 없고, 누군지 모르면 차단할 수 없고, 로그인하지
 * 않았으면 할 수 없다. 같은 규칙을 두 군데 적어 두면 한쪽만 고치는 날이 오므로
 * 신고 쪽을 그대로 쓴다.
 */
export function isBlockable(authorId: string | null, viewerId: string | null): boolean {
  return isReportable(authorId, viewerId);
}
