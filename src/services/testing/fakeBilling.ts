// 테스트용 가짜 스토어. 실제 결제 없이 구매·복원·실패를 흉내 낸다.

import { OwnedPurchase, PREMIUM_PRODUCTS, planOfProduct } from '../../domain/entitlement';
import { BillingApi, BillingProduct } from '../billing';

const CATALOG: readonly BillingProduct[] = [
  { productId: PREMIUM_PRODUCTS.monthly, plan: 'monthly', priceLabel: '₩2,900' },
  { productId: PREMIUM_PRODUCTS.yearly, plan: 'yearly', priceLabel: '₩19,900' },
  { productId: PREMIUM_PRODUCTS.lifetime, plan: 'lifetime', priceLabel: '₩39,000' },
];

export interface FakeBilling extends BillingApi {
  /** 스토어가 이미 가지고 있다고 해 둘 보유 목록 */
  seed(purchases: readonly OwnedPurchase[]): void;
  /** 다음 호출부터 모든 요청이 실패한다 */
  fail(message?: string): void;
  connected(): boolean;
  calls(): readonly string[];
}

export function createFakeBilling(options: { expiresAt?: string } = {}): FakeBilling {
  let owned: OwnedPurchase[] = [];
  let failure: string | null = null;
  let open = false;
  const log: string[] = [];

  const guard = (name: string): void => {
    log.push(name);
    if (failure !== null) throw new Error(failure);
  };

  return {
    async connect(): Promise<void> {
      guard('connect');
      open = true;
    },
    async disconnect(): Promise<void> {
      guard('disconnect');
      open = false;
    },
    async products(): Promise<BillingProduct[]> {
      guard('products');
      return CATALOG.map((product) => ({ ...product }));
    },
    async buy(productId: string): Promise<OwnedPurchase[]> {
      guard('buy');
      const plan = planOfProduct(productId);
      if (plan === null) throw new Error(`unknown product: ${productId}`);
      const expiresAt = plan === 'lifetime' ? null : (options.expiresAt ?? '2099-01-01T00:00:00.000Z');
      owned = [...owned.filter((p) => p.productId !== productId), { productId, expiresAt }];
      return owned.map((purchase) => ({ ...purchase }));
    },
    async restore(): Promise<OwnedPurchase[]> {
      guard('restore');
      return owned.map((purchase) => ({ ...purchase }));
    },
    seed(purchases: readonly OwnedPurchase[]): void {
      owned = purchases.map((purchase) => ({ ...purchase }));
    },
    fail(message = 'store unavailable'): void {
      failure = message;
    },
    connected(): boolean {
      return open;
    },
    calls(): readonly string[] {
      return [...log];
    },
  };
}
