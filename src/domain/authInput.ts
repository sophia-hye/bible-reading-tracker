// 계정 화면의 "보내기 버튼이 왜 안 눌리는가" — 순수 함수 (Domain).
//
// 입력이 덜 갖춰지면 버튼을 죽여 두는데, 이유를 적어 주지 않으면 사용자는 앱이 고장 난
// 줄 안다(2026-12-13: 로그인이 안 된다는 보고의 실제 모습이 이것이었다. 서버에는 요청이
// 한 건도 닿지 않았다). 아직 아무것도 적지 않은 사람에게는 아무 말도 하지 않는다 —
// 화면을 열자마자 빨간 글씨가 떠 있으면 그것도 꾸짖는 것이다.

import { normalizePhone } from './phone';

/** 비밀번호 최소 길이 — 화면의 버튼 판정과 같은 값을 쓴다 */
export const MIN_PASSWORD = 6;

export type PhoneBlock = 'empty' | 'format' | null;
export type EmailBlock = 'empty' | 'email' | 'password' | null;

/** 전화번호 입력이 보내기를 막는 이유. 막지 않으면 null */
export function phoneBlockReason(raw: string): PhoneBlock {
  if (raw.trim().length === 0) return 'empty';
  return normalizePhone(raw) === null ? 'format' : null;
}

/** 이메일·비밀번호 입력이 보내기를 막는 이유. 막지 않으면 null */
export function emailBlockReason(email: string, password: string): EmailBlock {
  const trimmed = email.trim();
  if (trimmed.length === 0 && password.length === 0) return 'empty';
  if (trimmed.length === 0) return 'email';
  if (password.length < MIN_PASSWORD) return 'password';
  return null;
}
