// 스토어 결제의 포트(interface) — 앱 코드는 이 모양만 알고, 실제 구현은 lib/billing에 둔다.
// 이렇게 갈라 두면 스토어 SDK 없이(=Expo Go·jest에서) 결제 흐름을 돌려볼 수 있다.

import type { OwnedPurchase, PremiumPlan } from '../domain/entitlement';

export interface BillingProduct {
  productId: string;
  plan: PremiumPlan;
  /** 스토어가 그 나라 통화·형식으로 만들어 준 가격 문자열. 앱에서 가격을 꾸미지 않는다 */
  priceLabel: string;
}

/**
 * 역본 단품의 가격표. `plan`이 없다 — 역본은 구독 묶음이 아니라 한 종씩 사는 상품이다.
 * 프리미엄 상품과 한 타입으로 합치지 않는 이유는 그 구분이 정산(FR-53)의 전제이기 때문이다.
 */
export interface VersionProduct {
  productId: string;
  /** src/domain/versionCatalog.ts의 PaidVersion.id */
  versionId: string;
  priceLabel: string;
}

export interface RestoreOptions {
  /**
   * App Store와 거래 내역을 맞출지.
   *
   * iOS에서 이 동기화(StoreKit의 sync)는 **Apple 계정 로그인 창을 띄운다**. 앱을 켤 때마다
   * 돌리면 사용자는 아무것도 안 했는데 암호를 묻는 창을 받고, 그 창이 첫 화면을 가린다.
   * Apple이 요구하는 것(3.1.1)은 복원 "수단"을 두는 것이지 시작할 때마다 돌리는 것이 아니다.
   * 그래서 사용자가 "구매 복원"을 직접 눌렀을 때만 켠다.
   */
  readonly syncWithStore?: boolean;
}

export interface BillingApi {
  /** 스토어 연결. 이미 연결되어 있으면 아무 일도 하지 않는다 */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** 판매 중인 프리미엄 상품 목록 */
  products(): Promise<BillingProduct[]>;
  /** 판매 중인 역본 단품 목록. 팔 수 있는 역본이 없으면 빈 목록 (FR-50) */
  versionProducts(): Promise<VersionProduct[]>;
  /** 구매 흐름을 띄우고, 끝난 뒤의 보유 목록을 돌려준다 */
  buy(productId: string): Promise<OwnedPurchase[]>;
  /**
   * 보유 내역을 다시 읽는다. 기본은 조용한 읽기 - 로그인 창을 띄우지 않는다.
   * 기기를 바꾼 사용자를 위해서는 `syncWithStore`를 켠다(Apple 심사 3.1.1)
   */
  restore(options?: RestoreOptions): Promise<OwnedPurchase[]>;
}
