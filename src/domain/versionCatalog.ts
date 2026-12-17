// 유료 역본 단품 — 순수 함수 (Domain). FR-50·52·53.
//
// 프리미엄(구독)과 **섞지 않는다**. 프리미엄은 원가가 0인 편의 기능 묶음이지만, 역본은
// 저작권자에게 판매 건수를 정산해야 해서 상품 ID를 역본별로 따로 등록해야 하고
// (FR-53) 그 분리는 사후에 불가능하다. 그래서 권한 판정도 여기서 따로 한다.
//
// **지금은 아무 역본도 팔지 않는다.** 본문이 없고(번들은 개역한글·WEB뿐) 저작권 허락도
// 아직 오지 않았다. 받을 수 없는 본문에 돈을 받으면 환불 요청과 심사 거부가 남는다.
// 그래서 목록은 보여 주되 `blocked`가 비어 있는 역본만 살 수 있게 하고, 본문과 허락이
// 준비되면 그 역본의 `blocked`를 null로 바꾸는 것만으로 열린다.

import type { OwnedPurchase } from './entitlement';

/** 아직 팔 수 없는 이유 — 화면이 이 값으로 안내 문구를 고른다 */
export type VersionBlocker = 'copyright' | 'text';

export interface PaidVersion {
  /**
   * 읽음 기록의 역본 차원에 들어갈 식별자.
   * BibleVersion 유니온(src/types/bible.ts)에 더하는 것은 본문이 들어온 뒤다 —
   * 미리 더하면 고를 수 있게 되고, 고르면 빈 본문 화면이 열린다.
   */
  id: string;
  label: string;
  /** 스토어 상품 ID. 역본별 분리 등록이 정산의 전제다 (FR-53) */
  productId: string;
  /** 성명표시권 이행 — 본문 화면에 그대로 노출한다 */
  attribution: string;
  /** null이면 지금 팔 수 있다 */
  blocked: VersionBlocker | null;
}

/**
 * 유료 역본 목록. 상품 ID는 설계서 §9.3에서 정한 값이다.
 *
 * 둘 다 `blocked: 'copyright'`다 — 대한성서공회·Biblica 회신 전에는 본문을 실을 수도,
 * 팔 수도 없다. 회신이 오면 본문을 번들에 넣고 이 값을 null로 바꾼다.
 */
export const PAID_VERSIONS: readonly PaidVersion[] = [
  {
    id: 'KRV_REVISED',
    label: '개역개정',
    productId: 'version.krv_revised',
    attribution: '성경전서 개역개정판 © 대한성서공회',
    blocked: 'copyright',
  },
  {
    id: 'NIV',
    label: 'NIV (English)',
    productId: 'version.niv',
    attribution: 'New International Version © Biblica',
    blocked: 'copyright',
  },
];

/** 상품 ID 앞머리 — 프리미엄 상품(`premium.*`)과 한눈에 갈라 둔다 */
export const VERSION_PRODUCT_PREFIX = 'version.';

export function paidVersion(id: string): PaidVersion | null {
  return PAID_VERSIONS.find((v) => v.id === id) ?? null;
}

export function paidVersionOfProduct(productId: string): PaidVersion | null {
  return PAID_VERSIONS.find((v) => v.productId === productId) ?? null;
}

/**
 * 역본 단품의 상품 ID인가.
 *
 * 목록에 없는 `version.*`도 참으로 본다 — 다음 판에서 더한 역본을 산 사용자가 이 판으로
 * 되돌아왔을 때, 그 구매를 "모르는 상품"으로 버리면 보유 목록에서 사라진다.
 */
export function isVersionProduct(productId: string): boolean {
  return typeof productId === 'string' && productId.startsWith(VERSION_PRODUCT_PREFIX);
}

/** 지금 팔 수 있는 역본. 지금은 빈 목록이다 */
export function sellableVersions(): PaidVersion[] {
  return PAID_VERSIONS.filter((v) => v.blocked === null);
}

/**
 * 보유한 역본 식별자.
 *
 * 역본은 일회성 구매라 만료가 없다(expiresAt === null). 그래도 만료가 적혀 오면 지킨다 —
 * 스토어가 환불된 구매를 만료로 알려 주는 경우에 산 적 없는 역본이 열리지 않도록.
 */
export function ownedVersionIds(purchases: readonly OwnedPurchase[], nowISO: string): string[] {
  const ids = new Set<string>();
  for (const purchase of purchases) {
    if (!isVersionProduct(purchase.productId)) continue;
    if (purchase.expiresAt !== null && purchase.expiresAt <= nowISO) continue;
    const version = paidVersionOfProduct(purchase.productId);
    // 목록에 없는 역본은 이 판이 보여 줄 수 없다 — 보유 판정에서만 조용히 빠진다
    if (version !== null) ids.add(version.id);
  }
  return [...ids];
}

export function ownsVersion(
  purchases: readonly OwnedPurchase[],
  versionId: string,
  nowISO: string,
): boolean {
  return ownedVersionIds(purchases, nowISO).includes(versionId);
}
