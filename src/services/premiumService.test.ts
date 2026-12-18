import { FREE, PREMIUM_PRODUCTS } from '../domain/entitlement';
import { PAID_VERSIONS, sellableVersions } from '../domain/versionCatalog';
import {
  buyPremium,
  buyVersion,
  cachedEntitlement,
  cachedOwnedVersions,
  premiumProducts,
  refreshEntitlement,
  versionPrices,
} from './premiumService';
import { createFakeBilling } from './testing/fakeBilling';
import { createMemoryStore } from './testing/memoryStore';

const NOW = '2026-12-08T00:00:00.000Z';
const NEXT_MONTH = '2027-01-07T00:00:00.000Z';

describe('cachedEntitlement', () => {
  it('is free when nothing was ever cached', async () => {
    await expect(cachedEntitlement(createMemoryStore(), NOW)).resolves.toEqual(FREE);
  });

  it('reads the entitlement back without touching the store', async () => {
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();
    await buyPremium(billing, store, PREMIUM_PRODUCTS.monthly, NOW);

    const offline = await cachedEntitlement(store, NOW);
    expect(offline).toEqual({ premium: true, plan: 'monthly', expiresAt: NEXT_MONTH });
  });

  it('lets a cached subscription run out instead of trusting it forever', async () => {
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();
    await buyPremium(billing, store, PREMIUM_PRODUCTS.monthly, NOW);

    await expect(cachedEntitlement(store, '2027-02-01T00:00:00.000Z')).resolves.toEqual(FREE);
  });

  it('falls back to free on unreadable cache instead of throwing', async () => {
    const broken = createMemoryStore({ brt_purchases: '{{not json' });
    await expect(cachedEntitlement(broken, NOW)).resolves.toEqual(FREE);
  });

  it('falls back to free when the cache cannot be read at all', async () => {
    const store = createMemoryStore();
    store.failReads();
    await expect(cachedEntitlement(store, NOW)).resolves.toEqual(FREE);
  });

  it('ignores cached rows that are not purchases', async () => {
    const store = createMemoryStore({ brt_purchases: '{"purchases":[1,"x",{"productId":5}]}' });
    await expect(cachedEntitlement(store, NOW)).resolves.toEqual(FREE);
  });
});

describe('refreshEntitlement', () => {
  // 시작할 때 App Store와 맞추면 iOS가 Apple 계정 로그인 창을 띄운다. 사용자는 아무것도
  // 하지 않았는데 암호를 묻는 창을 받고, 그 창이 첫 화면을 가린다
  it('does not sync with the store unless asked', async () => {
    const billing = createFakeBilling();
    await refreshEntitlement(billing, createMemoryStore(), NOW);

    expect(billing.restoreCalls()).toEqual([{}]);
  });

  it('syncs with the store when the user asked to restore', async () => {
    const billing = createFakeBilling();
    await refreshEntitlement(billing, createMemoryStore(), NOW, { syncWithStore: true });

    expect(billing.restoreCalls()).toEqual([{ syncWithStore: true }]);
  });

  it('restores what the store already knows about and caches it', async () => {
    const billing = createFakeBilling();
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();

    const entitlement = await refreshEntitlement(billing, store, NOW);

    expect(entitlement).toEqual({ premium: true, plan: 'lifetime', expiresAt: null });
    await expect(cachedEntitlement(store, NOW)).resolves.toEqual(entitlement);
  });

  it('connects before asking the store', async () => {
    const billing = createFakeBilling();
    await refreshEntitlement(billing, createMemoryStore(), NOW);
    expect(billing.calls()).toEqual(['connect', 'restore']);
  });

  it('keeps the cached entitlement when the store is unreachable', async () => {
    const working = createFakeBilling();
    working.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();
    await refreshEntitlement(working, store, NOW);

    const offline = createFakeBilling();
    offline.fail();
    await expect(refreshEntitlement(offline, store, NOW)).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
  });

  it('keeps premium when the store suddenly reports nothing — 계정이 잠깐 빠진 기기', async () => {
    const billing = createFakeBilling();
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();
    await refreshEntitlement(billing, store, NOW);

    // 스토어 계정이 로그아웃되면 예외 없이 빈 목록이 온다 — 환불과 구분되지 않는다
    billing.seed([]);
    await expect(refreshEntitlement(billing, store, NOW)).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
    await expect(cachedEntitlement(store, NOW)).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
  });

  it('recovers when the store reports the purchase again', async () => {
    const billing = createFakeBilling();
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();
    await refreshEntitlement(billing, store, NOW);

    billing.seed([]);
    await refreshEntitlement(billing, store, NOW);
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    await refreshEntitlement(billing, store, NOW);

    // 빈 응답이 끊겼으므로 유예 시계도 지워진다 — 3일 뒤에도 프리미엄이 유지된다
    billing.seed([]);
    await expect(refreshEntitlement(billing, store, '2026-12-11T00:00:01.000Z')).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
  });

  it('drops the purchase once the store has reported nothing for three days — 환불·해지 반영', async () => {
    const billing = createFakeBilling();
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();
    await refreshEntitlement(billing, store, NOW);

    billing.seed([]);
    await refreshEntitlement(billing, store, NOW);
    const afterGrace = '2026-12-11T00:00:01.000Z';
    await expect(refreshEntitlement(billing, store, afterGrace)).resolves.toEqual(FREE);
    await expect(cachedEntitlement(store, afterGrace)).resolves.toEqual(FREE);
  });

  it('stays free when there was nothing cached to protect', async () => {
    const billing = createFakeBilling();
    const store = createMemoryStore();
    await expect(refreshEntitlement(billing, store, NOW)).resolves.toEqual(FREE);
  });

  it('still reports the entitlement when the cache cannot be written', async () => {
    const billing = createFakeBilling();
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    const store = createMemoryStore();
    store.failWrites();

    await expect(refreshEntitlement(billing, store, NOW)).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
  });
});

describe('buyPremium', () => {
  it('grants premium and caches it', async () => {
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();

    const entitlement = await buyPremium(billing, store, PREMIUM_PRODUCTS.yearly, NOW);

    expect(entitlement).toEqual({ premium: true, plan: 'yearly', expiresAt: NEXT_MONTH });
    await expect(cachedEntitlement(store, NOW)).resolves.toEqual(entitlement);
  });

  it('lets a failed purchase surface instead of pretending it worked', async () => {
    const billing = createFakeBilling();
    billing.fail('user cancelled');
    await expect(
      buyPremium(billing, createMemoryStore(), PREMIUM_PRODUCTS.monthly, NOW),
    ).rejects.toThrow('billing.failed');
  });

  it('grants premium even when the store does not report it back yet', async () => {
    // 안드로이드는 승인 직후 보유 목록 조회가 그 구매를 아직 비추지 않는 창이 있다
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();
    const slow: typeof billing = {
      ...billing,
      async buy(): Promise<never[]> {
        return [];
      },
    };

    // 어댑터가 빈 목록을 돌려줘도, 이미 캐시에 있던 평생 구매는 지켜진다
    billing.seed([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }]);
    await refreshEntitlement(billing, store, NOW);
    await expect(buyPremium(slow, store, PREMIUM_PRODUCTS.monthly, NOW)).resolves.toEqual({
      premium: true,
      plan: 'lifetime',
      expiresAt: null,
    });
  });

  it('keeps the longer expiry when the same plan comes from two places', async () => {
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();
    await buyPremium(billing, store, PREMIUM_PRODUCTS.monthly, NOW);

    const renewed = '2027-02-07T00:00:00.000Z';
    const later = createFakeBilling({ expiresAt: renewed });
    await expect(buyPremium(later, store, PREMIUM_PRODUCTS.monthly, NOW)).resolves.toEqual({
      premium: true,
      plan: 'monthly',
      expiresAt: renewed,
    });
  });

  it('refuses a product that is not a premium product', async () => {
    const billing = createFakeBilling();
    await expect(buyPremium(billing, createMemoryStore(), 'version.niv', NOW)).rejects.toThrow(
      'billing.notPremiumProduct',
    );
    expect(billing.calls()).not.toContain('buy');
  });
});

describe('premiumProducts', () => {
  it('lists the three premium products in price order', async () => {
    const products = await premiumProducts(createFakeBilling());
    expect(products.map((p) => p.plan)).toEqual(['monthly', 'yearly', 'lifetime']);
  });

  it('is empty when the store cannot be reached — 화면이 깨지지 않게', async () => {
    const billing = createFakeBilling();
    billing.fail();
    await expect(premiumProducts(billing)).resolves.toEqual([]);
  });
});

// ── 역본 단품 (FR-50~53) ───────────────────────────────────────────────────────
//
// 지금은 팔 수 있는 역본이 없다(저작권 답을 기다리는 중). 그래서 이 묶음이 지키는 것은
// "팔리지 않는다"가 아니라 **돈이 오가지 않는다**는 것이다 — 화면이 실수로 잠긴 역본의
// 구매를 불러도 스토어 창이 열리지 않아야 한다.

describe('buyVersion', () => {
  it('refuses a product that is not a translation', async () => {
    const billing = createFakeBilling();
    await expect(
      buyVersion(billing, createMemoryStore(), PREMIUM_PRODUCTS.monthly, NOW),
    ).rejects.toThrow('billing.notVersionProduct');
    expect(billing.calls()).not.toContain('buy');
  });

  it('refuses a translation that is not on sale yet, without reaching the store', async () => {
    const billing = createFakeBilling();
    const locked = PAID_VERSIONS.find((version) => version.blocked !== null);
    expect(locked).toBeDefined();

    await expect(buyVersion(billing, createMemoryStore(), locked!.productId, NOW)).rejects.toThrow(
      'billing.notOnSale',
    );
    expect(billing.calls()).not.toContain('buy');
  });

  it('keeps every paid translation locked while the copyright reply is pending', () => {
    // 이 단정이 깨지는 날이 곧 "팔아도 되는 날"이다. 그때 서버 영수증 검증(§9.1)을 함께 켠다
    expect(sellableVersions()).toEqual([]);
  });
});

describe('cachedOwnedVersions', () => {
  it('is empty when nothing was ever bought', async () => {
    await expect(cachedOwnedVersions(createMemoryStore(), NOW)).resolves.toEqual([]);
  });

  it('does not turn a premium subscription into an owned translation', async () => {
    const billing = createFakeBilling({ expiresAt: NEXT_MONTH });
    const store = createMemoryStore();
    await buyPremium(billing, store, PREMIUM_PRODUCTS.monthly, NOW);

    await expect(cachedOwnedVersions(store, NOW)).resolves.toEqual([]);
  });

  it('reads a translation bought earlier back from the same cache as premium', async () => {
    const store = createMemoryStore({
      brt_purchases: JSON.stringify({
        purchases: [{ productId: PAID_VERSIONS[0]!.productId, expiresAt: null }],
        emptySince: null,
      }),
    });

    await expect(cachedOwnedVersions(store, NOW)).resolves.toEqual([PAID_VERSIONS[0]!.id]);
  });
});

describe('versionPrices', () => {
  it('is empty while no translation is on sale', async () => {
    await expect(versionPrices(createFakeBilling())).resolves.toEqual([]);
  });

  it('answers with an empty list instead of throwing when the store is unreachable', async () => {
    const billing = createFakeBilling();
    billing.fail();
    await expect(versionPrices(billing)).resolves.toEqual([]);
  });
});
