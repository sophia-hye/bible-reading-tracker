// 프리미엄 권한 판정 — 순수 함수 (Domain). FR-49.
//
// 스토어에서 받아 온 보유 상품 목록을 "지금 무엇을 쓸 수 있는가"로 바꾸는 것만 한다.
// 영수증 검증·네트워크·저장소는 어댑터(lib/billing)와 스토어(lib/store)의 몫이다.
//
// 주의: 이 판정은 기기 안에서만 이뤄지므로 기기 시계를 되돌리면 만료를 늦출 수 있다.
// 프리미엄은 편의 기능이라 그 정도 위험을 받아들이지만, 저작권 사용료가 걸린
// 유료 역본(FR-50·52)은 반드시 서버 측 영수증 검증을 거쳐야 한다.

/** 프리미엄 상품 종류 — 월·연 구독과 평생 일회성 */
export type PremiumPlan = 'monthly' | 'yearly' | 'lifetime';

/**
 * 스토어에 등록하는 상품 ID.
 *
 * 역본 단품(`version.*`)과 섞지 않는다 — 역본은 저작권자에게 판매 건수를 정산해야 해서
 * 상품 ID를 역본별로 분리 등록해야 하고(FR-53), 사후 분리가 불가능하다.
 */
export const PREMIUM_PRODUCTS = {
  monthly: 'premium.monthly',
  yearly: 'premium.yearly',
  lifetime: 'premium.lifetime',
} as const satisfies Record<PremiumPlan, string>;

/** 상품 ID → 프리미엄 종류. 모르는 상품이면 null */
export function planOfProduct(productId: string): PremiumPlan | null {
  for (const [plan, id] of Object.entries(PREMIUM_PRODUCTS)) {
    if (id === productId) return plan as PremiumPlan;
  }
  return null;
}

/** 스토어가 알려준 보유 상품 하나 */
export interface OwnedPurchase {
  productId: string;
  /** 구독 만료 시각(ISO). 평생 상품처럼 만료가 없으면 null */
  expiresAt: string | null;
}

export interface Entitlement {
  premium: boolean;
  plan: PremiumPlan | null;
  /** 구독이면 언제까지인지. 평생이거나 무료면 null */
  expiresAt: string | null;
}

/** 아무것도 사지 않은 상태 */
export const FREE: Entitlement = { premium: false, plan: null, expiresAt: null };

/** 프리미엄에 포함되는 기능들 — 유료 역본은 여기 없다(별도 단품, §9.1) */
export const PREMIUM_FEATURES = [
  'adFree',
  'verseUnit',
  'customGoal',
  'notes',
  'widget',
  'yearReport',
  'bookCycles',
  // 그룹 만들기만 프리미엄이다 — 초대받아 들어가는 것은 누구나 무료다(FR-69)
  'groupCreate',
] as const;

export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

function instantOf(iso: string | null): number | null {
  if (typeof iso !== 'string' || iso === '') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * 보유 상품 목록에서 지금의 권한을 뽑는다.
 *
 * 평생 상품이 있으면 그것이 이긴다. 없으면 아직 만료되지 않은 구독 중 가장 멀리 가는 것.
 * 모르는 상품 ID는 무시한다 — 역본 단품이 섞여 들어와도 프리미엄이 되지 않는다.
 */
export function entitlementOf(purchases: readonly OwnedPurchase[], nowISO: string): Entitlement {
  const now = instantOf(nowISO);
  let best: { plan: PremiumPlan; expiresAt: string; until: number } | null = null;

  for (const purchase of purchases) {
    const plan = planOfProduct(purchase.productId);
    if (plan === null) continue;
    if (plan === 'lifetime') return { premium: true, plan: 'lifetime', expiresAt: null };

    const until = instantOf(purchase.expiresAt);
    // 만료 시각을 읽을 수 없는 구독은 살아 있다고 볼 근거가 없다
    if (until === null || purchase.expiresAt === null) continue;
    // 시계를 읽을 수 없으면 만료 판정을 건너뛴다 — 결제한 사용자를 시계 문제로 잠그지 않는다
    if (now !== null && until <= now) continue;
    if (!best || until > best.until) best = { plan, expiresAt: purchase.expiresAt, until };
  }

  if (!best) return FREE;
  return { premium: true, plan: best.plan, expiresAt: best.expiresAt };
}

/** 이 권한으로 그 기능을 쓸 수 있는가 */
export function allows(entitlement: Entitlement, feature: PremiumFeature): boolean {
  // 지금은 프리미엄 하나뿐이라 기능별로 갈리지 않지만, 호출부가 기능 이름을 말하게 해 둔다.
  // 나중에 티어가 늘어도(교회 플랜 등) 호출부를 고치지 않고 여기만 바꾼다.
  return entitlement.premium && PREMIUM_FEATURES.includes(feature);
}
