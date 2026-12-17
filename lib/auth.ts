// 인증 헬퍼 (Application) — Supabase Auth 래퍼. 미설정 시 명확히 에러.
//
// 계정은 두 길로 만든다: 전화번호 + SMS 인증번호(무료 시작의 기본 길)와 이메일·비밀번호
// (예전 계정). 전화번호 쪽이 기본인 이유는 가입 단계를 하나로 줄이기 위해서다 —
// 비밀번호를 만들지도, 메일함을 열지도 않는다.
//
// 번호를 모양대로 믿지 않는다: 호출부가 src/domain/phone.normalizePhone으로 E.164로
// 모아서 넘긴다. 같은 사람이 다른 모양으로 입력해 계정이 갈라지는 것을 막는 유일한 지점이다.

import { getSupabase } from './supabase';

function client() {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase가 설정되지 않았습니다 (.env 키 필요)');
  return supabase;
}

export async function signUp(email: string, password: string): Promise<void> {
  const { error } = await client().auth.signUp({ email, password });
  if (error) throw new Error(error.message);
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await client().auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}

/**
 * 인증번호(SMS)를 보낸다.
 *
 * `shouldCreateUser`로 "가입"과 "로그인"을 가른다. 로그인에서 가입을 허용하면 번호를
 * 하나 잘못 누른 사용자가 빈 계정으로 들어가 제 기록이 사라진 것으로 본다.
 *
 * 전화번호는 E.164(`+8210...`)여야 한다 — normalizePhone을 거친 값을 넘길 것.
 */
export async function sendPhoneOtp(phone: string, allowSignUp: boolean): Promise<void> {
  const { error } = await client().auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: allowSignUp },
  });
  if (error) throw new Error(error.message);
}

/** 인증번호 확인 — 성공하면 세션이 생긴다 */
export async function verifyPhoneOtp(phone: string, token: string): Promise<void> {
  const { error } = await client().auth.verifyOtp({ phone, token, type: 'sms' });
  if (error) throw new Error(error.message);
}

export async function signOut(): Promise<void> {
  const { error } = await client().auth.signOut();
  if (error) throw new Error(error.message);
}

export async function getUserId(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export async function getUserEmail(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

/** 전화번호로 만든 계정의 번호 (E.164). 이메일 계정이면 null */
export async function getUserPhone(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  const phone = data.user?.phone;
  // Supabase는 번호가 없을 때 빈 문자열을 주기도 한다 — 화면이 빈 줄을 띄우지 않게 null로
  return typeof phone === 'string' && phone.length > 0 ? phone : null;
}
