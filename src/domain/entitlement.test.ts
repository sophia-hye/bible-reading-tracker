import {
  FREE,
  PREMIUM_FEATURES,
  PREMIUM_PRODUCTS,
  allows,
  entitlementOf,
  planOfProduct,
} from './entitlement';

const NOW = '2026-12-08T00:00:00.000Z';

describe('planOfProduct', () => {
  it('maps every premium product id to its plan', () => {
    expect(planOfProduct(PREMIUM_PRODUCTS.monthly)).toBe('monthly');
    expect(planOfProduct(PREMIUM_PRODUCTS.yearly)).toBe('yearly');
    expect(planOfProduct(PREMIUM_PRODUCTS.lifetime)).toBe('lifetime');
  });

  it('is null for anything else — 역본 단품은 프리미엄이 아니다', () => {
    expect(planOfProduct('version.krv_revised')).toBeNull();
    expect(planOfProduct('')).toBeNull();
  });
});

describe('entitlementOf', () => {
  it('nothing owned means free', () => {
    expect(entitlementOf([], NOW)).toEqual(FREE);
  });

  it('lifetime never expires', () => {
    expect(entitlementOf([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }], NOW)).toEqual(
      {
        premium: true,
        plan: 'lifetime',
        expiresAt: null,
      },
    );
  });

  it('a live subscription grants premium with its expiry', () => {
    const until = '2027-01-07T00:00:00.000Z';
    expect(entitlementOf([{ productId: PREMIUM_PRODUCTS.monthly, expiresAt: until }], NOW)).toEqual(
      {
        premium: true,
        plan: 'monthly',
        expiresAt: until,
      },
    );
  });

  it('an expired subscription grants nothing', () => {
    const past = '2026-12-07T23:59:59.000Z';
    expect(entitlementOf([{ productId: PREMIUM_PRODUCTS.yearly, expiresAt: past }], NOW)).toEqual(
      FREE,
    );
  });

  it('expiry exactly at now has run out', () => {
    expect(entitlementOf([{ productId: PREMIUM_PRODUCTS.monthly, expiresAt: NOW }], NOW)).toEqual(
      FREE,
    );
  });

  it('lifetime wins over a live subscription', () => {
    const result = entitlementOf(
      [
        { productId: PREMIUM_PRODUCTS.monthly, expiresAt: '2027-01-07T00:00:00.000Z' },
        { productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null },
      ],
      NOW,
    );
    expect(result.plan).toBe('lifetime');
    expect(result.expiresAt).toBeNull();
  });

  it('among live subscriptions the furthest expiry wins', () => {
    const result = entitlementOf(
      [
        { productId: PREMIUM_PRODUCTS.monthly, expiresAt: '2026-12-20T00:00:00.000Z' },
        { productId: PREMIUM_PRODUCTS.yearly, expiresAt: '2027-11-20T00:00:00.000Z' },
      ],
      NOW,
    );
    expect(result).toEqual({
      premium: true,
      plan: 'yearly',
      expiresAt: '2027-11-20T00:00:00.000Z',
    });
  });

  it('ignores products it does not know', () => {
    expect(entitlementOf([{ productId: 'version.niv', expiresAt: null }], NOW)).toEqual(FREE);
  });

  it('a subscription with no expiry cannot be verified, so it grants nothing', () => {
    expect(entitlementOf([{ productId: PREMIUM_PRODUCTS.monthly, expiresAt: null }], NOW)).toEqual(
      FREE,
    );
    expect(
      entitlementOf([{ productId: PREMIUM_PRODUCTS.monthly, expiresAt: 'soon' }], NOW),
    ).toEqual(FREE);
  });

  it('an unreadable clock does not lock a paying user out', () => {
    const live = [{ productId: PREMIUM_PRODUCTS.yearly, expiresAt: '2027-01-07T00:00:00.000Z' }];
    expect(entitlementOf(live, 'not-a-date').premium).toBe(true);
    expect(entitlementOf(live, '').premium).toBe(true);
  });

  it('does not mutate the list it is given', () => {
    const purchases = [
      { productId: PREMIUM_PRODUCTS.monthly, expiresAt: '2026-12-20T00:00:00.000Z' },
      { productId: PREMIUM_PRODUCTS.yearly, expiresAt: '2027-11-20T00:00:00.000Z' },
    ];
    const snapshot = JSON.stringify(purchases);
    entitlementOf(purchases, NOW);
    expect(JSON.stringify(purchases)).toBe(snapshot);
  });
});

describe('allows', () => {
  const premium = entitlementOf([{ productId: PREMIUM_PRODUCTS.lifetime, expiresAt: null }], NOW);

  it('free users get none of the premium features', () => {
    for (const feature of PREMIUM_FEATURES) expect(allows(FREE, feature)).toBe(false);
  });

  it('premium users get all of them', () => {
    for (const feature of PREMIUM_FEATURES) expect(allows(premium, feature)).toBe(true);
  });

  it('covers the features the plan puts behind premium', () => {
    // 절 단위 체크(FR-42)와 맞춤 통독 계획(FR-24)은 프리미엄으로 옮겼다
    expect(PREMIUM_FEATURES).toContain('verseUnit');
    expect(PREMIUM_FEATURES).toContain('customGoal');
    expect(PREMIUM_FEATURES).toContain('adFree');
  });
});
