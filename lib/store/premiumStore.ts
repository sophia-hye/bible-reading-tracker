// 프리미엄 권한 상태 (Zustand) — 화면들이 같은 판정을 보도록 한곳에 둔다. FR-49.
//
// readingStore와 따로 두는 이유: 읽기 기록과 결제는 수명이 다르다. 결제는 로그아웃해도
// 기기(스토어 계정)에 남고, 읽기 기록은 사용자 계정에 붙는다.

import { create } from 'zustand';
import { FREE, allows, type Entitlement, type PremiumFeature } from '../../src/domain/entitlement';
import { withGrant } from '../../src/domain/premiumGrant';
import type { BillingApi, BillingProduct, VersionProduct } from '../../src/services/billing';
import {
  buyPremium,
  buyVersion,
  cachedEntitlement,
  cachedOwnedVersions,
  premiumProducts,
  refreshEntitlement,
  versionPrices,
} from '../../src/services/premiumService';
import { asyncKeyValue } from '../asyncKeyValue';
import { createSupabaseRemote } from '../remote/supabaseRemote';
import { isSupabaseConfigured } from '../supabase';

const now = (): string => new Date().toISOString();

/**
 * 결제 없이 준 프리미엄을 읽는 통로 (FR-63). 키가 없으면 null — 그때는 스토어 권한만 쓴다.
 */
const remote = isSupabaseConfigured ? createSupabaseRemote() : null;

/**
 * 스토어 권한에 서버 부여를 얹는다.
 *
 * 네트워크가 없거나 서버가 답하지 않으면 **스토어 권한을 그대로 돌려준다**. 부여를 못 읽었다고
 * 결제한 사람의 권한까지 막으면 안 된다. 반대로 부여만으로 열린 권한은 오프라인에서 닫힌다 —
 * 증정은 기록이 서버에 있고, 이 앱은 오프라인 우선이라 캐시에 넣어 두면 지울 길이 마땅찮다.
 */
async function applyGrant(base: Entitlement, stamp: string): Promise<Entitlement> {
  if (remote === null) return base;
  try {
    return withGrant(base, await remote.premiumGrant(), stamp);
  } catch (error) {
    console.warn('프리미엄 부여 조회 실패:', error);
    return base;
  }
}

/**
 * 스토어 결제는 네이티브 모듈이라 Expo Go에서는 모듈을 불러오는 것 자체가 터진다.
 * 그래서 정적으로 import하지 않고 처음 쓸 때 받아 오며, 실패하면 null로 두어
 * 결제만 빠지고 앱은 계속 돌아가게 한다 — 실기기 검증은 EAS 개발 빌드에서 한다.
 */
let billing: BillingApi | null = null;
let billingMissing = false;

function getBilling(): BillingApi | null {
  if (billing !== null || billingMissing) return billing;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const adapter = require('../billing/storeBilling') as typeof import('../billing/storeBilling');
    billing = adapter.createStoreBilling();
  } catch (error) {
    console.warn('스토어 결제를 쓸 수 없습니다(개발 빌드가 필요합니다):', error);
    billingMissing = true;
  }
  return billing;
}

/**
 * 권한을 바꾼 횟수. 느린 조회가 뒤늦게 끝나 **더 새로운 결과를 덮어쓰는 것**을 막는다.
 *
 * 실패 경로: 앱 시작의 `refreshEntitlement`가 느린 네트워크에서 20초를 끌고, 그 사이
 * 사용자가 결제를 끝낸다. 늦게 도착한 조회 결과는 구매 이전 시점의 목록이므로, 그대로
 * set하면 방금 결제한 프리미엄이 사라진다.
 */
let generation = 0;

interface PremiumStore {
  /** 캐시를 읽어 첫 판정을 내렸는가 — 그 전에는 화면이 잠금 상태를 깜빡이지 않게 기다린다 */
  ready: boolean;
  entitlement: Entitlement;
  products: BillingProduct[];
  /** 보유한 유료 역본 식별자 (src/domain/versionCatalog.ts의 PaidVersion.id) */
  ownedVersions: string[];
  /** 판매 중인 역본 단품 가격표. 팔 수 있는 역본이 없으면 비어 있다 */
  versionProducts: VersionProduct[];
  /** 구매·복원이 진행 중 */
  busy: boolean;
  /** 사용자에게 보여 줄 마지막 오류 */
  error: string | null;
  /** 캐시로 즉시 판정하고, 이어서 스토어에 다시 물어본다 */
  init: () => Promise<void>;
  loadProducts: () => Promise<void>;
  loadVersionProducts: () => Promise<void>;
  /** 구매. 성공하면 true */
  buy: (productId: string) => Promise<boolean>;
  /** 역본 단품 구매. 성공하면 true */
  buyVersion: (productId: string) => Promise<boolean>;
  /** 이 역본을 쓸 수 있는가 — 무료 역본은 이 판정을 거치지 않는다 */
  ownsVersion: (versionId: string) => boolean;
  /** 구매 복원 (Apple 심사 3.1.1). 복원 후 프리미엄이면 true */
  restore: () => Promise<boolean>;
  clearError: () => void;
  /** 이 기능을 쓸 수 있는가 */
  can: (feature: PremiumFeature) => boolean;
  /**
   * 서버 부여를 다시 읽는다 (FR-63). 계정이 바뀌면 불러야 한다 —
   * 부여는 **계정**에 붙고 구매는 기기(스토어 계정)에 붙는다. 앱 시작 때만 읽으면
   * 로그인한 그 자리에서는 아직 무료로 보인다.
   */
  refreshGrant: () => Promise<void>;
}

export const usePremiumStore = create<PremiumStore>((set, get) => ({
  ready: false,
  entitlement: FREE,
  products: [],
  ownedVersions: [],
  versionProducts: [],
  busy: false,
  error: null,

  async init(): Promise<void> {
    const mine = generation;
    try {
      // 1) 기기에 저장해 둔 보유 목록으로 즉시 판정 — 오프라인에서도 프리미엄이 유지된다
      const stamp = now();
      const [cached, versions] = await Promise.all([
        cachedEntitlement(asyncKeyValue, stamp),
        cachedOwnedVersions(asyncKeyValue, stamp),
      ]);
      const withServer = await applyGrant(cached, stamp);
      if (generation === mine) set({ entitlement: withServer, ownedVersions: versions });
    } catch (error) {
      console.warn('프리미엄 캐시 조회 실패:', error);
    } finally {
      // 어떤 경우에도 ready를 세운다. 여기서 막히면 잠금 판정이 영구히 열린 채로 남아
      // 절 단위 체크와 "광고 없음"이 모두 무료로 풀린다
      set({ ready: true });
    }

    // 2) 스토어에 다시 물어 환불·해지·갱신을 반영한다
    const api = getBilling();
    // 스토어를 쓸 수 없는 기기(Expo Go 등)에서도 서버 부여는 살아 있어야 한다
    if (api === null) return;
    try {
      const stamp = now();
      const fresh = await applyGrant(await refreshEntitlement(api, asyncKeyValue, stamp), stamp);
      // refreshEntitlement가 방금 캐시를 새로 썼으므로 역본도 그 캐시에서 다시 읽는다
      const versions = await cachedOwnedVersions(asyncKeyValue, stamp);
      // 그 사이 구매·복원이 있었으면 이 결과는 낡았다 — 버린다
      if (generation === mine) set({ entitlement: fresh, ownedVersions: versions });
    } catch (error) {
      console.warn('프리미엄 상태 갱신 실패:', error);
    }
  },

  async refreshGrant(): Promise<void> {
    const mine = generation;
    const stamp = now();
    try {
      // 스토어 권한은 캐시에서 다시 읽고 그 위에 지금 계정의 부여를 얹는다 —
      // 그래야 로그아웃했을 때 이전 계정의 부여가 남지 않는다
      const base = await cachedEntitlement(asyncKeyValue, stamp);
      const next = await applyGrant(base, stamp);
      if (generation === mine) set({ entitlement: next });
    } catch (error) {
      console.warn('프리미엄 부여 갱신 실패:', error);
    }
  },

  async loadProducts(): Promise<void> {
    const api = getBilling();
    if (api === null) {
      set({ products: [] });
      return;
    }
    set({ products: await premiumProducts(api) });
  },

  async loadVersionProducts(): Promise<void> {
    const api = getBilling();
    if (api === null) {
      set({ versionProducts: [] });
      return;
    }
    set({ versionProducts: await versionPrices(api) });
  },

  async buy(productId: string): Promise<boolean> {
    const api = getBilling();
    if (api === null) {
      set({ error: '이 기기에서는 결제를 쓸 수 없습니다.' });
      return false;
    }
    if (get().busy) return false;
    generation += 1;
    set({ busy: true, error: null });
    try {
      const entitlement = await buyPremium(api, asyncKeyValue, productId, now());
      generation += 1;
      set({ entitlement });
      return entitlement.premium;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'billing.failed' });
      return false;
    } finally {
      // finally로 풀지 않으면 한 번 터진 뒤 모든 결제·복원이 조용히 거부된다
      set({ busy: false });
    }
  },

  async buyVersion(productId: string): Promise<boolean> {
    const api = getBilling();
    if (api === null) {
      set({ error: '이 기기에서는 결제를 쓸 수 없습니다.' });
      return false;
    }
    if (get().busy) return false;
    generation += 1;
    set({ busy: true, error: null });
    try {
      const versions = await buyVersion(api, asyncKeyValue, productId, now());
      generation += 1;
      set({ ownedVersions: versions });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'billing.failed' });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  async restore(): Promise<boolean> {
    const api = getBilling();
    if (api === null) {
      set({ error: '이 기기에서는 결제를 쓸 수 없습니다.' });
      return false;
    }
    if (get().busy) return false;
    generation += 1;
    set({ busy: true, error: null });
    try {
      const stamp = now();
      // 사용자가 직접 누른 복원이다 - 여기서만 App Store와 맞춘다(로그인 창이 뜰 수 있다)
      const entitlement = await applyGrant(
        await refreshEntitlement(api, asyncKeyValue, stamp, { syncWithStore: true }),
        stamp,
      );
      const versions = await cachedOwnedVersions(asyncKeyValue, stamp);
      generation += 1;
      set({ entitlement, ownedVersions: versions });
      // 역본만 산 사용자에게 "복원할 내역이 없다"고 하면 안 된다 — 복원은 성공했다
      if (!entitlement.premium && versions.length === 0) {
        set({ error: '복원할 구매 내역이 없습니다.' });
      }
      return entitlement.premium;
    } catch (error) {
      console.warn('구매 복원 실패:', error);
      set({ error: '구매 내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  clearError(): void {
    set({ error: null });
  },

  ownsVersion(versionId: string): boolean {
    return get().ownedVersions.includes(versionId);
  },

  can(feature: PremiumFeature): boolean {
    return allows(get().entitlement, feature);
  },
}));

/** 광고를 띄워야 하는 사용자인가 — 판정이 끝나기 전에는 띄우지 않는다 */
export function useShowsAds(): boolean {
  return usePremiumStore((s) => s.ready && !s.entitlement.premium);
}
