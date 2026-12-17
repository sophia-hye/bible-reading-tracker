// 서버가 준 프리미엄 — 순수 함수 (Domain). 설계 §9.2.
//
// 결제 없이 프리미엄을 주어야 할 때가 있다. 테스터, 교회에 드리는 계정, 사과의 뜻으로 드리는
// 기간. 스토어 결제만으로는 이것을 표현할 수 없다(결제는 스토어 계정에 붙고, 우리가 만들어
// 줄 수도 없다). 그래서 서버에 "이 계정에 언제까지"를 적어 두고 앱이 읽는다.
//
// 부여는 **서버에서만** 한다. 앱에는 쓰기 길이 없다(RLS: select만) — 앱이 스스로에게 프리미엄을
// 줄 수 있으면 그것은 권한이 아니다.

import { FREE, type Entitlement } from './entitlement';

export interface PremiumGrant {
  /** ISO 시각. null이면 기한 없음 */
  until: string | null;
}

function instantOf(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** 부여가 아직 살아 있는가. 기한이 없으면 살아 있다 */
export function grantActive(grant: PremiumGrant, nowISO: string): boolean {
  if (grant.until === null) return true;
  const until = instantOf(grant.until);
  const now = instantOf(nowISO);
  // 시각을 읽을 수 없으면 준 적 없는 것으로 본다 — 읽히지 않는 값으로 권한을 열지 않는다
  if (until === null) return false;
  if (now === null) return false;
  return until > now;
}

/**
 * 스토어 권한에 서버 부여를 얹는다.
 *
 * **구매가 이긴다.** 돈을 낸 사람의 요금제를 부여로 덮으면 마이페이지에 "증정"으로 보이고,
 * 갱신일·해지 안내도 사라진다.
 *
 * 부여로 열린 권한은 `plan`이 null이다 — 요금제가 아니기 때문이다. 화면은 그것으로 "증정"임을
 * 알아보고 다르게 말한다.
 */
export function withGrant(
  base: Entitlement,
  grant: PremiumGrant | null,
  nowISO: string,
): Entitlement {
  if (base.premium) return base;
  if (grant === null || !grantActive(grant, nowISO)) return base;
  return { premium: true, plan: null, expiresAt: grant.until };
}

/** 부여만으로 만든 권한 (스토어를 쓸 수 없는 기기에서) */
export function grantOnly(grant: PremiumGrant | null, nowISO: string): Entitlement {
  return withGrant(FREE, grant, nowISO);
}
