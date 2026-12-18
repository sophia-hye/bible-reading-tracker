import type { OwnedPurchase } from './entitlement';
import {
  isVersionProduct,
  ownedVersionIds,
  ownsVersion,
  paidVersion,
  paidVersionOfProduct,
  PAID_VERSIONS,
  sellableVersions,
} from './versionCatalog';

const NOW = '2026-12-08T00:00:00.000Z';

describe('PAID_VERSIONS', () => {
  it('지금은 팔 수 있는 역본이 없다 — 본문도 저작권 허락도 없다', () => {
    expect(sellableVersions()).toEqual([]);
    for (const version of PAID_VERSIONS) {
      expect(version.blocked).toBe('copyright');
    }
  });

  it('상품 ID가 역본마다 다르다 — 같으면 판매 건수를 나눠 정산할 수 없다 (FR-53)', () => {
    const ids = PAID_VERSIONS.map((v) => v.productId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith('version.')).toBe(true);
  });

  it('성명표시권 이행 — 출처가 비어 있는 역본이 없다', () => {
    for (const version of PAID_VERSIONS) {
      expect(version.attribution.length).toBeGreaterThan(0);
    }
  });

  it('식별자로도 상품 ID로도 찾을 수 있다', () => {
    expect(paidVersion('KRV_REVISED')?.label).toBe('개역개정');
    expect(paidVersionOfProduct('version.niv')?.id).toBe('NIV');
    expect(paidVersion('KRV')).toBeNull(); // 번들 역본은 여기 없다
    expect(paidVersionOfProduct('premium.monthly')).toBeNull();
  });
});

describe('isVersionProduct', () => {
  it('프리미엄 상품과 가른다', () => {
    expect(isVersionProduct('version.niv')).toBe(true);
    expect(isVersionProduct('premium.yearly')).toBe(false);
  });

  it('목록에 없는 version.* 도 역본으로 본다 — 다음 판에서 산 역본을 버리지 않는다', () => {
    expect(isVersionProduct('version.esv')).toBe(true);
  });

  it('상품 ID가 아니면 거짓', () => {
    expect(isVersionProduct('')).toBe(false);
    expect(isVersionProduct(undefined as unknown as string)).toBe(false);
  });
});

describe('ownedVersionIds', () => {
  const owned = (productId: string, expiresAt: string | null = null): OwnedPurchase => ({
    productId,
    expiresAt,
  });

  it('산 역본만 돌려준다', () => {
    expect(ownedVersionIds([owned('version.niv'), owned('premium.lifetime')], NOW)).toEqual([
      'NIV',
    ]);
  });

  it('프리미엄만 산 사용자는 역본을 갖지 않는다 — 구독에 역본이 포함되지 않는다', () => {
    expect(ownedVersionIds([owned('premium.lifetime')], NOW)).toEqual([]);
    expect(ownsVersion([owned('premium.yearly')], 'NIV', NOW)).toBe(false);
  });

  it('만료가 지난 구매는 열어 주지 않는다 — 환불을 만료로 알려 오는 스토어가 있다', () => {
    expect(ownedVersionIds([owned('version.niv', '2026-01-01T00:00:00.000Z')], NOW)).toEqual([]);
    expect(ownedVersionIds([owned('version.niv', '2099-01-01T00:00:00.000Z')], NOW)).toEqual([
      'NIV',
    ]);
  });

  it('같은 역본이 두 번 와도 한 번만 센다', () => {
    expect(ownedVersionIds([owned('version.niv'), owned('version.niv')], NOW)).toEqual(['NIV']);
  });

  it('이 판이 모르는 역본은 조용히 빠진다 — 보여 줄 이름이 없다', () => {
    expect(ownedVersionIds([owned('version.esv')], NOW)).toEqual([]);
  });

  it('아무것도 사지 않은 상태', () => {
    expect(ownedVersionIds([], NOW)).toEqual([]);
  });
});
