// 스토어 결제의 포트(interface) — 앱 코드는 이 모양만 알고, 실제 구현은 lib/billing에 둔다.
// 이렇게 갈라 두면 스토어 SDK 없이(=Expo Go·jest에서) 결제 흐름을 돌려볼 수 있다.

import type { OwnedPurchase, PremiumPlan } from '../domain/entitlement';

export interface BillingProduct {
  productId: string;
  plan: PremiumPlan;
  /** 스토어가 그 나라 통화·형식으로 만들어 준 가격 문자열. 앱에서 가격을 꾸미지 않는다 */
  priceLabel: string;
}

export interface BillingApi {
  /** 스토어 연결. 이미 연결되어 있으면 아무 일도 하지 않는다 */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** 판매 중인 프리미엄 상품 목록 */
  products(): Promise<BillingProduct[]>;
  /** 구매 흐름을 띄우고, 끝난 뒤의 보유 목록을 돌려준다 */
  buy(productId: string): Promise<OwnedPurchase[]>;
  /** 구매 복원 — 기기를 바꾼 사용자를 위해 필수다(Apple 심사 3.1.1) */
  restore(): Promise<OwnedPurchase[]>;
}
