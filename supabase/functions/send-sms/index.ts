// Send SMS Hook - Supabase Auth가 보낼 인증번호를 솔라피로 내보낸다.
//
// 왜 훅이 필요한가: Supabase는 문자를 직접 보내지 않고, 내장 연동 목록(Twilio 등)에
// 국내 업체가 없다. 훅을 걸면 Supabase가 번호와 인증번호를 이 함수로 넘기고,
// 실제 발송은 우리가 고른 업체로 한다. FR-54(전화번호로 시작하기)의 마지막 조각이다.
//
// 배포: supabase functions deploy send-sms --no-verify-jwt
//   토큰이 발급되기 **전에** 불리는 훅이라 JWT 검증을 끄고, 대신 아래에서
//   Standard Webhooks 서명으로 요청이 진짜 Supabase에서 왔는지 확인한다.
//
// 훅 주소에 **반드시** ?forceFunctionRegion=ap-northeast-2 를 붙인다.
//   솔라피는 전송자격인증제(전기통신사업법 제22조의11)에 따라 국외 IP의 문자 발송을
//   막는데, 공지가 "서버 위치가 해외인 서버리스·엣지"를 그 대상으로 콕 집어 적고 있다.
//   엣지 함수는 요청자와 가까운 리전에서 도니, 서울로 못박지 않으면 어느 날 조용히
//   해외에서 돌다가 403 OverseasAccessBlocked를 받는다.
//
//   2026-12-15 실측(3회): 리전 ap-northeast-2, 바깥으로 나가는 IPv4 3.36.26.42,
//   국가 KR(Amazon). api.solapi.com은 AAAA가 없어 IPv4로만 접속하므로 이 값이 기준이다.
//   막히면 응답에 요청 IP와 국가가 찍혀 오니, 그때 Postgres 함수 훅으로 옮긴다.
//
// 필요한 시크릿 (supabase secrets set, 저장소에 두지 않는다):
//   SEND_SMS_HOOK_SECRETS  Supabase가 훅을 만들 때 준 v1,whsec_... 값
//   SOLAPI_API_KEY         솔라피 콘솔에서 발급
//   SOLAPI_API_SECRET      같이 발급. 노출되면 남이 내 잔액으로 문자를 보낸다
//   SOLAPI_SENDER          사전등록을 마친 발신번호 (01012345678)

import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';

const SOLAPI_SEND_URL = 'https://api.solapi.com/messages/v4/send';

/** 훅 전체에 5초 예산이 있다. 업체가 늦으면 인증 자체가 실패하므로 먼저 끊는다 */
const SEND_TIMEOUT_MS = 3500;

interface SendSmsPayload {
  readonly user: { readonly phone?: string };
  readonly sms: { readonly otp?: string };
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (value === undefined || value === '') {
    throw new Error(`환경 변수 ${name}이 없습니다`);
  }
  return value;
}

/**
 * 앱은 E.164(+821062918111)로 보내고 솔라피는 국내 번호를 0으로 시작하는 모양으로 받는다.
 * 해외 번호는 발송 단가와 설정이 따로라 지금은 받지 않는다 - 조용히 실패하는 대신
 * 분명히 거절해서, 왜 안 왔는지 찾느라 헤매지 않게 한다.
 */
function toSolapiNumber(e164: string): string {
  if (!e164.startsWith('+82')) {
    throw new Error('국내 번호로만 보낼 수 있습니다');
  }
  return `0${e164.slice(3)}`;
}

/**
 * 솔라피 인증 헤더. 날짜와 salt를 이어 붙여 API Secret으로 HMAC-SHA256 서명한다.
 * Secret 자체는 절대 요청에 담기지 않는다 - 서명만 간다.
 */
async function authorization(apiKey: string, apiSecret: string): Promise<string> {
  const date = new Date().toISOString();
  const salt = crypto.randomUUID().replace(/-/g, '');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(date + salt));
  const signature = Array.from(new Uint8Array(signed))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

/** 단문(SMS) 한 통에 들어가는 길이로 짧게 쓴다. 광고가 아니라 정보성이라 (광고) 표기는 없다 */
function messageText(otp: string): string {
  return `[한장한절] 인증번호 ${otp}`;
}

async function sendViaSolapi(phone: string, otp: string): Promise<void> {
  const header = await authorization(requireEnv('SOLAPI_API_KEY'), requireEnv('SOLAPI_API_SECRET'));
  const body = {
    message: {
      to: toSolapiNumber(phone),
      from: requireEnv('SOLAPI_SENDER'),
      text: messageText(otp),
    },
  };

  const response = await fetch(SOLAPI_SEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: header },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    // 응답 본문에 인증번호는 들어 있지 않다. 업체가 돌려준 사유만 남긴다
    const reason = await response.text().catch(() => '');
    throw new Error(`솔라피 발송 실패 (${response.status}): ${reason.slice(0, 200)}`);
  }
}

function jsonResponse(body: unknown, status: number, retryAfter = false): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  // 429·503만 Supabase가 다시 시도한다. 나머지는 그대로 사용자에게 오류로 간다
  if (retryAfter) headers['retry-after'] = 'true';
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: { message: 'POST만 받습니다' } }, 405);
  }

  let payload: SendSmsPayload;
  try {
    const raw = await req.text();
    const secret = requireEnv('SEND_SMS_HOOK_SECRETS').replace('v1,whsec_', '');
    payload = new Webhook(secret).verify(raw, Object.fromEntries(req.headers)) as SendSmsPayload;
  } catch (error) {
    // 서명이 맞지 않으면 Supabase가 보낸 요청이 아니다. 내용은 보지 않고 버린다
    console.error('훅 서명 검증 실패:', error);
    return jsonResponse({ error: { message: '서명이 올바르지 않습니다' } }, 401);
  }

  const phone = payload.user?.phone;
  const otp = payload.sms?.otp;
  if (typeof phone !== 'string' || typeof otp !== 'string' || phone === '' || otp === '') {
    return jsonResponse({ error: { message: '번호 또는 인증번호가 없습니다' } }, 400);
  }

  try {
    await sendViaSolapi(phone, otp);
  } catch (error) {
    const message = error instanceof Error ? error.message : '알 수 없는 오류';
    console.error('문자 발송 실패:', message);
    // 업체가 잠깐 막힌 것일 수 있으므로 다시 시도할 수 있는 오류로 돌려준다
    return jsonResponse({ error: { http_code: 429, message } }, 429, true);
  }

  return jsonResponse({}, 200);
});
