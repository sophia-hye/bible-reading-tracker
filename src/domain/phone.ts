// 전화번호 정규화 — 순수 함수 (Domain). 무료 시작의 계정 식별자.
//
// 왜 도메인에 두는가: 같은 사람이 "010-6291-8111", "01062918111", "+82 10 6291 8111"을
// 번갈아 입력한다. 이 셋이 **같은 하나**로 모이지 않으면 계정이 세 개로 갈라지고,
// 사용자는 자기 기록이 사라진 것으로 본다. 그래서 서버로 보내기 전에 한 모양으로 모은다.
//
// 저장·전송에는 E.164(+821062918111)만 쓴다. 화면에만 보기 좋은 모양으로 되돌린다.

/** 한국 국가번호 */
export const KR_DIAL = '82';

/** E.164 전체 길이 상한 — 국가번호 포함 15자리 (ITU-T E.164) */
const E164_MAX_DIGITS = 15;

/** 국가번호를 뺀 최소 길이. 이보다 짧으면 번호가 아니다 */
const MIN_NATIONAL_DIGITS = 8;

/** 한국 휴대전화 국번 (0을 뗀 뒤의 맨 앞) */
const KR_MOBILE_PREFIXES = ['10', '11', '16', '17', '18', '19'] as const;

function digitsOf(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * 한국 번호의 가입자 번호 길이가 맞는가.
 *
 * 010은 8자리(10-1234-5678), 옛 011·016~019는 7자리도 있다. 상한만 두고 열어 두면
 * 자릿수가 하나 빠진 번호로 계정이 만들어지고, 그 사람은 다시 들어올 방법이 없다.
 */
function isKrMobile(national: string): boolean {
  const prefix = national.slice(0, 2);
  if (!(KR_MOBILE_PREFIXES as readonly string[]).includes(prefix)) return false;
  const subscriber = national.length - 2;
  return prefix === '10' ? subscriber === 8 : subscriber === 7 || subscriber === 8;
}

/**
 * 입력을 E.164(`+` 포함)로 모은다. 번호로 볼 수 없으면 null.
 *
 * - `+`로 시작하면 그 국가번호를 그대로 믿는다(한국 밖 사용자)
 * - `0`으로 시작하면 한국 번호로 보고 0을 떼어 +82를 붙인다
 * - `82`로 시작하면 `+`만 붙인다. **그 뒤의 0도 떼어낸다** — "+82 010 ..."은
 *   사람들이 가장 자주 쓰는 모양이고, 그대로 두면 없는 번호가 된다
 */
export function normalizePhone(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  // 국제 표기: 국가번호를 추측하지 않고 자릿수만 본다
  if (trimmed.startsWith('+')) {
    const digits = digitsOf(trimmed);
    if (digits.length < MIN_NATIONAL_DIGITS + 1 || digits.length > E164_MAX_DIGITS) return null;
    return digits.startsWith(KR_DIAL) ? krFromDigits(digits.slice(KR_DIAL.length)) : `+${digits}`;
  }

  const digits = digitsOf(trimmed);
  if (digits.length === 0) return null;
  if (digits.startsWith(KR_DIAL) && !digits.startsWith('0')) {
    return krFromDigits(digits.slice(KR_DIAL.length));
  }
  return krFromDigits(digits);
}

/** 국가번호를 뗀 한국 번호 → E.164. 앞의 0은 떼고, 휴대전화 모양만 받는다 */
function krFromDigits(rest: string): string | null {
  const national = rest.startsWith('0') ? rest.slice(1) : rest;
  if (!isKrMobile(national)) return null;
  return `+${KR_DIAL}${national}`;
}

/**
 * 화면에 보여 줄 모양. 한국 번호는 익숙한 010-0000-0000으로 되돌리고,
 * 그 밖의 번호는 E.164 그대로 둔다 — 나라마다 다른 묶음을 추측하면 틀린 번호로 읽힌다.
 */
export function formatPhone(e164: string): string {
  if (typeof e164 !== 'string') return '';
  if (!e164.startsWith(`+${KR_DIAL}`)) return e164;
  const national = e164.slice(KR_DIAL.length + 1);
  if (!isKrMobile(national)) return e164;
  const head = `0${national.slice(0, 2)}`;
  const tail = national.slice(2);
  const mid = tail.length === 8 ? tail.slice(0, 4) : tail.slice(0, 3);
  return `${head}-${mid}-${tail.slice(mid.length)}`;
}

/** 인증번호(SMS) 자릿수 — Supabase 기본값 */
export const OTP_LENGTH = 6;

/** 인증번호에서 숫자만 남긴다. 길이가 맞지 않으면 null */
export function normalizeOtp(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const digits = digitsOf(raw);
  return digits.length === OTP_LENGTH ? digits : null;
}
