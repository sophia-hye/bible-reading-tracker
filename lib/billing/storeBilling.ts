// BillingApi 포트의 실제 구현 — App Store / Google Play 직접 연동 (react-native-iap).
//
// 중간 서비스(RevenueCat 등)를 쓰지 않는다. 대신 스토어마다 다른 사정을 여기서 흡수한다:
//   - 구매 결과는 반환값이 아니라 purchaseUpdatedListener로 온다 → 프라미스로 감싼다
//   - 안드로이드 구독은 offerToken이 필요하다 → 상품을 먼저 조회해 받아 온다
//   - 안드로이드는 만료일을 알려주지 않는다 → src/domain/subscriptionExpiry 참고
//   - 거래를 끝내지(finishTransaction) 않으면 구글이 3일 뒤 자동 환불한다
//
// 네이티브 모듈이라 Expo Go에서는 동작하지 않는다 — EAS 개발 빌드가 필요하다.
//
// 영수증 검증은 하지 않는다. 프리미엄은 원가가 0인 편의 기능이라 기기 판정으로 충분하지만,
// 저작권 사용료를 정산해야 하는 유료 역본(FR-50·52)은 서버 측 검증을 반드시 거쳐야 한다.

import {
  endConnection,
  fetchProducts,
  finishTransaction,
  getActiveSubscriptions,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'react-native-iap';
import {
  PREMIUM_PRODUCTS,
  planOfProduct,
  type OwnedPurchase,
  type PremiumPlan,
} from '../../src/domain/entitlement';
import { expiryOf } from '../../src/domain/subscriptionExpiry';
import {
  isVersionProduct,
  paidVersionOfProduct,
  sellableVersions,
} from '../../src/domain/versionCatalog';
import type {
  BillingApi,
  BillingProduct,
  RestoreOptions,
  VersionProduct,
} from '../../src/services/billing';
import { isExpoGo } from '../native/available';

const SUBSCRIPTION_SKUS = [PREMIUM_PRODUCTS.monthly, PREMIUM_PRODUCTS.yearly];
const ONE_TIME_SKUS = [PREMIUM_PRODUCTS.lifetime];

/** 팔 수 있는 역본의 상품 ID. 지금은 빈 목록이다 (versionCatalog) */
function versionSkus(): string[] {
  return sellableVersions().map((version) => version.productId);
}

/** 구매 흐름을 이만큼 기다린다 — 사용자가 결제창을 열어 둔 채 둔 경우를 끊는다 */
const PURCHASE_TIMEOUT_MS = 5 * 60 * 1000;

function isPremiumSku(productId: string): boolean {
  return planOfProduct(productId) !== null;
}

/**
 * 이 앱이 아는 상품인가. 복원에서 역본 구매를 함께 걷어 와야 한다 —
 * 프리미엄만 걸러내면 역본을 산 사용자가 기기를 바꾼 뒤 그 역본을 잃는다(Apple 3.1.1).
 */
function isKnownSku(productId: string): boolean {
  return isPremiumSku(productId) || isVersionProduct(productId);
}

/** 안드로이드 구독 구매에 필요한 offerToken — iOS에서는 빈 목록이면 된다 */
async function androidOffers(sku: string): Promise<{ sku: string; offerToken: string }[]> {
  try {
    const products = (await fetchProducts({ skus: [sku], type: 'subs' })) ?? [];
    const offers = products.flatMap((product) =>
      'subscriptionOffers' in product && Array.isArray(product.subscriptionOffers)
        ? product.subscriptionOffers
        : [],
    );
    return offers
      .map((offer) => offer.offerTokenAndroid)
      .filter((token): token is string => typeof token === 'string' && token !== '')
      .slice(0, 1)
      .map((offerToken) => ({ sku, offerToken }));
  } catch (error) {
    console.warn('구독 오퍼 조회 실패:', error);
    return [];
  }
}

/**
 * 구매 결과를 기다린다. requestPurchase는 결과를 반환하지 않고 리스너로 알려주므로,
 * 리스너를 먼저 걸어 둔 뒤 요청해야 빠른 응답을 놓치지 않는다.
 */
async function awaitPurchase(sku: string, start: () => Promise<unknown>): Promise<Purchase> {
  return new Promise<Purchase>((resolve, reject) => {
    let done = false;
    const finish = (settle: () => void): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      updated.remove();
      failed.remove();
      settle();
    };

    const updated = purchaseUpdatedListener((purchase) => {
      if (purchase.productId !== sku) return;
      finish(() => resolve(purchase));
    });
    const failed = purchaseErrorListener((error) => {
      finish(() => reject(new Error(error.message)));
    });
    const timer = setTimeout(() => {
      finish(() => reject(new Error('billing.noResponse')));
    }, PURCHASE_TIMEOUT_MS);

    start().catch((error: unknown) => {
      finish(() => reject(error instanceof Error ? error : new Error(String(error))));
    });
  });
}

/** 구매 하나에서 만료 시각(ms)을 꺼낸다 — iOS만 값을 준다 */
function expirationOf(purchase: Purchase): number | null {
  const value = (purchase as { expirationDateIOS?: number | null }).expirationDateIOS;
  return typeof value === 'number' ? value : null;
}

/** 끝나지 않은 거래를 닫는다 — 구글의 3일 자동 환불과 iOS의 재생(replay)을 막는다 */
async function settle(purchase: Purchase): Promise<void> {
  try {
    await finishTransaction({ purchase, isConsumable: false });
  } catch (error) {
    // 닫지 못해도 권한 판정은 그대로다 — 다음 실행에서 다시 시도된다
    console.warn('거래 종료 실패:', error);
  }
}

let expoGoWarned = false;

export function createStoreBilling(): BillingApi {
  let open = false;

  const ensureOpen = async (): Promise<void> => {
    if (open) return;
    // Expo Go에서는 초기화를 시도조차 하지 않는다. react-native-iap은 이 경우 스스로
    // console.error와 함께 던져 개발 중에 빨간 화면을 띄우는데, 호출부(premiumService)는
    // 어차피 이 오류를 삼키고 무료로 되돌린다 — 그러니 소리만 남는다.
    if (isExpoGo()) {
      if (!expoGoWarned) {
        console.warn('스토어를 쓸 수 없습니다(개발 빌드가 필요합니다) — 무료로 둡니다.');
        expoGoWarned = true;
      }
      throw new Error('billing.unavailable');
    }
    await initConnection();
    open = true;
  };

  const restore = async ({ syncWithStore = false }: RestoreOptions = {}): Promise<
    OwnedPurchase[]
  > => {
    await ensureOpen();
    const nowMs = Date.now();
    const owned: OwnedPurchase[] = [];

    // iOS에서 App Store와 거래 내역을 맞춘다 - 기기를 바꾼 사용자를 위해(Apple 3.1.1).
    // 이 동기화는 Apple 계정 로그인 창을 띄우므로 사용자가 직접 눌렀을 때만 돈다
    if (syncWithStore) {
      try {
        await restorePurchases();
      } catch (error) {
        console.warn('구매 복원 동기화 실패:', error);
      }
    }

    const purchases = await getAvailablePurchases();
    for (const purchase of purchases) {
      if (!isKnownSku(purchase.productId)) continue;
      await settle(purchase);
      // 일회성 구매(평생·역본 단품)는 만료가 없다. 구독은 아래에서 따로 센다
      if (
        purchase.productId === PREMIUM_PRODUCTS.lifetime ||
        isVersionProduct(purchase.productId)
      ) {
        owned.push({ productId: purchase.productId, expiresAt: null });
      }
    }

    const active = await getActiveSubscriptions(SUBSCRIPTION_SKUS);
    for (const subscription of active) {
      if (!subscription.isActive || !isPremiumSku(subscription.productId)) continue;
      const expiresAt = expiryOf(subscription.expirationDateIOS, nowMs);
      // 만료를 적을 수 없는 구독은 보고하지 않는다 — null로 넣으면 영구 구독이 된다
      if (expiresAt === null) continue;
      owned.push({ productId: subscription.productId, expiresAt });
    }

    return owned;
  };

  return {
    async connect(): Promise<void> {
      await ensureOpen();
    },

    async disconnect(): Promise<void> {
      if (!open) return;
      await endConnection();
      open = false;
    },

    async versionProducts(): Promise<VersionProduct[]> {
      const skus = versionSkus();
      // 빈 목록으로 조회하면 스토어 SDK가 오류를 던진다 — 팔 역본이 없으면 묻지 않는다
      if (skus.length === 0) return [];
      await ensureOpen();
      const products = (await fetchProducts({ skus, type: 'in-app' })) ?? [];
      const found: VersionProduct[] = [];
      for (const product of products) {
        const version = paidVersionOfProduct(product.id);
        if (version === null) continue;
        found.push({
          productId: product.id,
          versionId: version.id,
          priceLabel: product.displayPrice,
        });
      }
      return found;
    },

    async products(): Promise<BillingProduct[]> {
      await ensureOpen();
      const [subs, oneTime] = await Promise.all([
        fetchProducts({ skus: SUBSCRIPTION_SKUS, type: 'subs' }),
        fetchProducts({ skus: ONE_TIME_SKUS, type: 'in-app' }),
      ]);
      const found: BillingProduct[] = [];
      for (const product of [...(subs ?? []), ...(oneTime ?? [])]) {
        const plan = planOfProduct(product.id);
        if (plan === null) continue;
        found.push({ productId: product.id, plan, priceLabel: product.displayPrice });
      }
      return found;
    },

    async buy(productId: string): Promise<OwnedPurchase[]> {
      const plan: PremiumPlan | null = planOfProduct(productId);
      // 역본 단품은 구독이 아니라 일회성 상품이다 — 평생 상품과 같은 길로 보낸다
      if (plan === null && !isVersionProduct(productId)) {
        throw new Error('billing.wrongProduct');
      }
      await ensureOpen();

      const purchase =
        plan === null || plan === 'lifetime'
          ? await awaitPurchase(productId, () =>
              requestPurchase({
                request: { apple: { sku: productId }, google: { skus: [productId] } },
                type: 'in-app',
              }),
            )
          : await awaitPurchase(productId, async () =>
              requestPurchase({
                request: {
                  apple: { sku: productId },
                  google: { skus: [productId], subscriptionOffers: await androidOffers(productId) },
                },
                type: 'subs',
              }),
            );

      await settle(purchase);

      // 방금 받은 구매를 1차 진실로 삼는다. 안드로이드는 승인 직후 보유 목록 조회가
      // 이 구매를 아직 비추지 않는 창이 있어, 재조회만 믿으면 결제한 사용자가 무료로 떨어진다.
      const justBought: OwnedPurchase = {
        productId,
        expiresAt: plan === 'lifetime' ? null : expiryOf(expirationOf(purchase), Date.now()),
      };

      let reported: OwnedPurchase[] = [];
      try {
        reported = await restore();
      } catch (error) {
        console.warn('구매 직후 보유 목록 조회 실패:', error);
      }
      return [justBought, ...reported.filter((row) => row.productId !== productId)];
    },

    restore,
  };
}
