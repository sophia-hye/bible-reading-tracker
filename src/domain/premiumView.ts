// 프리미엄 화면의 구매 구역 판단 — 순수 함수 (Domain).
//
// 스토어가 상품을 주지 못하면(개발 빌드가 아니거나, 상품 ID가 아직 등록되지 않았거나,
// 통신이 막혔거나) 요금제 줄이 한 줄도 그려지지 않는다. 그때 화면에 남는 유일한 버튼이
// '구매 복원'이라서, 산 적 없는 사람이 그것을 구매 버튼으로 읽는다(2026-12-13 보고).
// 그래서 "살 수 없는 상태"를 하나의 이름으로 두고 화면이 그것을 말하게 한다.

export type PurchaseSection = 'active' | 'plans' | 'unavailable';

export interface PurchaseSectionInput {
  /** 이미 프리미엄인가 */
  premium: boolean;
  /** 스토어가 준 상품 수 */
  productCount: number;
}

export function purchaseSection({ premium, productCount }: PurchaseSectionInput): PurchaseSection {
  // 보유 판정이 먼저다 — 스토어가 잠시 막혀도 이미 산 사람에게 살 수 없다고 말하지 않는다
  if (premium) return 'active';
  return productCount > 0 ? 'plans' : 'unavailable';
}
