// 테스트용 가짜 스토어. 실제 결제 없이 구매·복원·실패를 흉내 낸다.

import { OwnedPurchase, PREMIUM_PRODUCTS, planOfProduct } from '../../domain/entitlement';
import { paidVersionOfProduct, sellableVersions } from '../../domain/versionCatalog';
import { BillingApi, BillingProduct, RestoreOptions, VersionProduct } from '../billing';

const CATALOG: readonly BillingProduct[] = [
  { productId: PREMIUM_PRODUCTS.monthly, plan: 'monthly', priceLabel: '₩2,900' },
  { productId: PREMIUM_PRODUCTS.yearly, plan: 'yearly', priceLabel: '₩19,900' },
  { productId: PREMIUM_PRODUCTS.lifetime, plan: 'lifetime', priceLabel: '₩39,000' },
];

/**
 * 역본 가격표는 **팔 수 있는 역본**만 담는다 (versionCatalog.sellableVersions).
 * 저작권 답이 오기 전까지 이 목록은 비어 있고, 그래서 가짜 스토어도 빈 목록을 답한다 —
 * 화면이 잠긴 역본을 팔려고 하면 테스트에서 먼저 드러난다.
 */
const VERSION_CATALOG: readonly VersionProduct[] = sellableVersions().map((version) => ({
  productId: version.productId,
  versionId: version.id,
  priceLabel: '₩9,900',
}));

export interface FakeBilling extends BillingApi {
  /** 스토어가 이미 가지고 있다고 해 둘 보유 목록 */
  seed(purchases: readonly OwnedPurchase[]): void;
  /** 다음 호출부터 모든 요청이 실패한다 */
  fail(message?: string): void;
  connected(): boolean;
  calls(): readonly string[];
  /** restore가 어떤 옵션으로 불렸는지 - 시작할 때 App Store 동기화를 켰는지 보려고 둔다 */
  restoreCalls(): readonly RestoreOptions[];
}

export function createFakeBilling(options: { expiresAt?: string } = {}): FakeBilling {
  let owned: OwnedPurchase[] = [];
  let failure: string | null = null;
  let open = false;
  const log: string[] = [];
  const restoreLog: RestoreOptions[] = [];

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
    async versionProducts(): Promise<VersionProduct[]> {
      guard('versionProducts');
      return VERSION_CATALOG.map((product) => ({ ...product }));
    },
    async buy(productId: string): Promise<OwnedPurchase[]> {
      guard('buy');
      const plan = planOfProduct(productId);
      // 역본 단품은 plan이 없다 — 만료도 없다(한 번 사면 계속)
      if (plan === null && paidVersionOfProduct(productId) === null) {
        throw new Error(`unknown product: ${productId}`);
      }
      const expiresAt =
        plan === null || plan === 'lifetime'
          ? null
          : (options.expiresAt ?? '2099-01-01T00:00:00.000Z');
      owned = [...owned.filter((p) => p.productId !== productId), { productId, expiresAt }];
      return owned.map((purchase) => ({ ...purchase }));
    },
    async restore(options: RestoreOptions = {}): Promise<OwnedPurchase[]> {
      guard('restore');
      restoreLog.push({ ...options });
      return owned.map((purchase) => ({ ...purchase }));
    },
    restoreCalls(): readonly RestoreOptions[] {
      return restoreLog.map((entry) => ({ ...entry }));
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
