// 프리미엄 권한을 스토어에서 받아 오고 기기에 캐시하는 흐름 (FR-49).
//
// 왜 캐시하는가: 이 앱은 비행기 모드에서도 통독을 체크할 수 있어야 한다(오프라인 우선).
// 스토어에 닿지 못했다고 결제한 사용자의 기능을 잠그면 안 되므로, 마지막으로 확인한
// 보유 목록을 저장해 두고 그것으로 판정한다. 구독 만료는 캐시에서도 그대로 흐른다.

import {
  Entitlement,
  FREE,
  OwnedPurchase,
  entitlementOf,
  planOfProduct,
} from '../domain/entitlement';
import { ownedVersionIds, paidVersionOfProduct } from '../domain/versionCatalog';
import { BillingApi, BillingProduct, RestoreOptions, VersionProduct } from './billing';
import { KeyValueStore } from './keyValue';

const PURCHASES_KEY = 'brt_purchases';

const PLAN_ORDER: readonly string[] = ['monthly', 'yearly', 'lifetime'];

/**
 * 스토어가 "아무것도 안 샀다"고 답하기 시작한 뒤 캐시를 버리기까지 기다리는 기간.
 *
 * 스토어는 환불·해지와 "계정이 로그아웃됨·플레이 서비스 복구 중"을 구분해 주지 않는다.
 * 둘 다 예외 없이 빈 목록이다. 그래서 빈 응답 한 번으로 캐시를 지우면, 결제한 사용자가
 * 스토어 계정이 잠깐 빠진 기기에서 앱을 열었다는 이유로 프리미엄을 잃는다.
 * 빈 응답이 이 기간 내내 이어질 때만 실제로 해지된 것으로 본다.
 */
const EMPTY_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

interface CachedPurchases {
  purchases: OwnedPurchase[];
  /** 스토어가 처음으로 빈 목록을 답한 시각(ISO). 아니면 null */
  emptySince: string | null;
}

const NOTHING_CACHED: CachedPurchases = { purchases: [], emptySince: null };

/** 저장된 값을 믿지 않고 보유 목록의 모양을 맞춘다 */
function purchaseList(raw: unknown): OwnedPurchase[] {
  if (!Array.isArray(raw)) return [];
  const rows: OwnedPurchase[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { productId, expiresAt } = item as Record<string, unknown>;
    if (typeof productId !== 'string') continue;
    rows.push({
      productId,
      expiresAt: typeof expiresAt === 'string' ? expiresAt : null,
    });
  }
  return rows;
}

async function readCache(store: KeyValueStore): Promise<CachedPurchases> {
  try {
    const raw = await store.get(PURCHASES_KEY);
    if (raw === null) return NOTHING_CACHED;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      purchases: purchaseList(parsed.purchases),
      emptySince: typeof parsed.emptySince === 'string' ? parsed.emptySince : null,
    };
  } catch {
    // 캐시가 깨졌거나 읽히지 않으면 무료로 둔다 — 복원 버튼으로 되돌릴 수 있다
    return NOTHING_CACHED;
  }
}

async function writeCache(store: KeyValueStore, value: CachedPurchases): Promise<void> {
  try {
    await store.set(PURCHASES_KEY, JSON.stringify(value));
  } catch {
    // 캐시를 못 써도 이번 세션의 권한은 유효하다 — 다음 실행에서 복원하면 된다
  }
}

/** 같은 상품이 두 군데서 오면 만료가 더 먼 쪽을 남긴다 */
function merge(...lists: readonly OwnedPurchase[][]): OwnedPurchase[] {
  const best = new Map<string, OwnedPurchase>();
  for (const list of lists) {
    for (const purchase of list) {
      const kept = best.get(purchase.productId);
      if (kept === undefined) {
        best.set(purchase.productId, { ...purchase });
        continue;
      }
      // 만료 없음(평생)이 가장 멀다
      if (kept.expiresAt === null) continue;
      if (purchase.expiresAt === null || purchase.expiresAt > kept.expiresAt) {
        best.set(purchase.productId, { ...purchase });
      }
    }
  }
  return [...best.values()];
}

function instantOf(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** 스토어에 묻지 않고, 기기에 저장해 둔 보유 목록으로 판정한다 (앱 시작·오프라인) */
export async function cachedEntitlement(
  store: KeyValueStore,
  nowISO: string,
): Promise<Entitlement> {
  const cache = await readCache(store);
  return entitlementOf(cache.purchases, nowISO);
}

/**
 * 스토어에 물어 보유 목록을 새로 받아 캐시한다.
 *
 * 스토어에 닿지 못하면 캐시를 그대로 쓴다. 스토어가 **빈 목록**을 답했을 때는 바로 지우지
 * 않고 `EMPTY_GRACE_MS`만큼 캐시를 유지한다 — 환불·해지와 일시적인 계정 문제를 스토어가
 * 구분해 주지 않기 때문이다. 빈 응답이 그 기간 내내 이어지면 그때 실제로 버린다.
 */
export async function refreshEntitlement(
  billing: BillingApi,
  store: KeyValueStore,
  nowISO: string,
  options?: RestoreOptions,
): Promise<Entitlement> {
  let fromStore: readonly OwnedPurchase[];
  try {
    await billing.connect();
    fromStore = await billing.restore(options);
  } catch {
    return cachedEntitlement(store, nowISO);
  }

  if (fromStore.length > 0) {
    const purchases = merge([...fromStore]);
    await writeCache(store, { purchases, emptySince: null });
    return entitlementOf(purchases, nowISO);
  }

  const cache = await readCache(store);
  if (cache.purchases.length === 0) {
    await writeCache(store, NOTHING_CACHED);
    return FREE;
  }

  const emptySince = cache.emptySince ?? nowISO;
  const since = instantOf(emptySince);
  const now = instantOf(nowISO);
  const graceOver = since !== null && now !== null && now - since >= EMPTY_GRACE_MS;

  if (graceOver) {
    await writeCache(store, NOTHING_CACHED);
    return FREE;
  }

  await writeCache(store, { purchases: cache.purchases, emptySince });
  return entitlementOf(cache.purchases, nowISO);
}

/**
 * 구매 흐름. 실패(취소·결제 거절)는 호출부가 사용자에게 알릴 수 있도록 올려 보낸다.
 *
 * 어댑터가 돌려준 목록을 캐시와 **합친다**. 안드로이드는 구매 승인 직후 보유 목록 조회가
 * 그 구매를 아직 비추지 않는 창이 있어서, 스토어 재조회만 믿으면 방금 결제한 사용자가
 * 무료로 떨어지고 캐시까지 비워진다.
 */
export async function buyPremium(
  billing: BillingApi,
  store: KeyValueStore,
  productId: string,
  nowISO: string,
): Promise<Entitlement> {
  if (planOfProduct(productId) === null) {
    throw new Error('billing.notPremiumProduct');
  }
  let bought: readonly OwnedPurchase[];
  try {
    await billing.connect();
    bought = await billing.buy(productId);
  } catch (error) {
    console.error('프리미엄 결제 실패:', error);
    throw new Error('billing.failed');
  }

  const cache = await readCache(store);
  const purchases = merge(cache.purchases, [...bought]);
  await writeCache(store, { purchases, emptySince: null });
  return entitlementOf(purchases, nowISO);
}

/**
 * 보유한 역본 식별자 — 기기에 저장해 둔 목록으로 판정한다(프리미엄과 같은 캐시).
 *
 * 역본은 저작권 사용료가 걸린 상품이라 **출시 전에 서버 측 영수증 검증이 필요하다**.
 * 지금은 기기 판정뿐이므로 팔 수 있는 역본이 아직 없다(versionCatalog).
 */
export async function cachedOwnedVersions(store: KeyValueStore, nowISO: string): Promise<string[]> {
  const cache = await readCache(store);
  return ownedVersionIds(cache.purchases, nowISO);
}

/**
 * 역본 단품 구매. 보유 목록 캐시는 프리미엄과 한 벌을 쓰고, 상품 검증만 따로 한다.
 *
 * **팔 수 없는 역본은 여기서 막는다.** 화면이 실수로 잠긴 역본의 구매를 불러도 돈이
 * 오가지 않아야 한다 — 받을 수 없는 본문에 받은 돈은 환불과 심사 거부로 돌아온다.
 */
export async function buyVersion(
  billing: BillingApi,
  store: KeyValueStore,
  productId: string,
  nowISO: string,
): Promise<string[]> {
  const version = paidVersionOfProduct(productId);
  if (version === null) throw new Error('billing.notVersionProduct');
  if (version.blocked !== null) throw new Error('billing.notOnSale');

  let bought: readonly OwnedPurchase[];
  try {
    await billing.connect();
    bought = await billing.buy(productId);
  } catch (error) {
    console.error('역본 결제 실패:', error);
    throw new Error('billing.failed');
  }

  const cache = await readCache(store);
  const purchases = merge(cache.purchases, [...bought]);
  await writeCache(store, { purchases, emptySince: null });
  return ownedVersionIds(purchases, nowISO);
}

/** 역본 가격표. 팔 수 있는 역본이 없거나 스토어에 닿지 못하면 빈 목록 */
export async function versionPrices(billing: BillingApi): Promise<VersionProduct[]> {
  try {
    await billing.connect();
    return [...(await billing.versionProducts())];
  } catch (error) {
    console.warn('역본 상품 조회 실패:', error);
    return [];
  }
}

/** 가격표에 보여 줄 상품 목록. 스토어에 닿지 못하면 빈 목록 — 화면은 안내만 띄운다 */
export async function premiumProducts(billing: BillingApi): Promise<BillingProduct[]> {
  try {
    await billing.connect();
    const products = await billing.products();
    return [...products].sort((a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan));
  } catch (error) {
    console.warn('프리미엄 상품 조회 실패:', error);
    return [];
  }
}
