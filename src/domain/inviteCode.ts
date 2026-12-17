// 초대 코드 — 순수 함수 (Domain).
//
// 코드는 눈으로 읽고 손으로 옮겨 적고 전화로 불러 주는 물건이다. 그래서 글자판에서
// 헷갈리는 것을 뺀다(0·O·1·I·L). 영(0)과 오(O)를 가려 적어야 하는 코드는 받아 적는
// 그 자리에서 실패하고, 실패한 사람은 그룹에 들어오지 못한 채 앱을 닫는다.
//
// 코드를 **만드는** 쪽은 서버다(brt_new_invite_code). 여기서는 받아 적은 것을 읽고,
// 보여 주고, 주소로 싸고 푸는 일만 한다.

/** 글자판 — 서버의 brt_new_invite_code와 같아야 한다 */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const INVITE_LENGTH = 6;

/** 앱이 쓰는 주소 체계 (app.json의 scheme) */
export const APP_SCHEME = 'bibletracker';

/**
 * 받아 적은 모양을 코드로 되돌린다 — 소문자, 사이의 공백과 붙임표를 지운다.
 * 사람이 'abc-d23'이라 적은 것을 거절하는 것은 사람의 잘못이 아니다.
 */
export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** 코드로 쓸 수 있는 모양인가 — 길이와 글자판을 함께 본다 */
export function isInviteCode(raw: string): boolean {
  const code = normalizeInviteCode(raw);
  if (code.length !== INVITE_LENGTH) return false;
  return [...code].every((ch) => INVITE_ALPHABET.includes(ch));
}

/** 보여 줄 때는 셋씩 끊는다 — 여섯 자를 한 덩어리로 두면 옮겨 적다가 자리를 잃는다 */
export function formatInviteCode(code: string): string {
  const clean = normalizeInviteCode(code);
  if (clean.length !== INVITE_LENGTH) return code;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

/** 초대 주소. 링크를 누르면 앱의 /join/<code>가 열린다 */
export function inviteUrl(code: string, scheme: string = APP_SCHEME): string {
  return `${scheme}://join/${normalizeInviteCode(code)}`;
}

/**
 * 주소에서 코드를 꺼낸다. 뒤에 붙은 슬래시·물음표는 넘기고, 코드 모양이 아니면
 * null이다 — 모양이 아닌 것을 서버까지 들고 가 "없는 코드"라는 답을 받을 이유가 없다.
 */
export function inviteCodeFromUrl(url: string): string | null {
  const match = /\/join\/([^/?#]+)/.exec(url);
  const found = match?.[1];
  if (found === undefined) return null;
  const code = normalizeInviteCode(found);
  return isInviteCode(code) ? code : null;
}
