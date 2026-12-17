// 서버가 던진 말을 사람의 말로 — 순수 함수 (Domain).
//
// RPC는 영어 한 줄을 던진다('invite code not found'). 그것을 그대로 보여 주면
// 사용자는 제가 무엇을 잘못했는지 알 수 없고, 영어 화면에서도 서버 말투는 남의
// 말이다. 그래서 **열쇠로 바꾼다** — 모르는 오류는 모른다고 말하되, 아는 오류는
// 그 자리에서 무엇을 고쳐야 하는지 말해 준다.

const KEYS: ReadonlyArray<readonly [string, string]> = [
  ['invite code not found', 'comm.errCode'],
  ['group is full', 'comm.errFull'],
  ['too many challenges', 'comm.errTooManyChallenges'],
  ['too many groups', 'comm.errTooMany'],
  ['not a member', 'comm.errNotMember'],
  ['not authenticated', 'comm.errSignedOut'],
  ['nickname required', 'comm.errNickname'],
  ['group name required', 'comm.errName'],
  ['title required', 'comm.errName'],
];

/**
 * 서버 오류 한 줄 → i18n 열쇠.
 *
 * 담긴 글자를 찾는다(부분 일치) — supabase-js가 함수 이름을 앞에 붙여 돌려주기
 * 때문이다: 'joinGroup failed: invite code not found'.
 */
export function communityErrorKey(message: string): string {
  const text = message.toLowerCase();
  for (const [needle, key] of KEYS) {
    if (text.includes(needle)) return key;
  }
  return 'comm.errUnknown';
}
