import { FREE, type Entitlement } from './entitlement';
import { grantActive, grantOnly, withGrant } from './premiumGrant';

const NOW = '2026-12-14T00:00:00.000Z';
const PAID: Entitlement = { premium: true, plan: 'yearly', expiresAt: '2027-06-01T00:00:00.000Z' };

describe('grantActive — 부여가 살아 있는가', () => {
  it('기한이 없으면 살아 있다', () => {
    expect(grantActive({ until: null }, NOW)).toBe(true);
  });

  it('기한이 남아 있으면 살아 있다', () => {
    expect(grantActive({ until: '2026-12-31T00:00:00.000Z' }, NOW)).toBe(true);
  });

  it('지난 기한은 죽은 것이다', () => {
    expect(grantActive({ until: '2026-12-13T00:00:00.000Z' }, NOW)).toBe(false);
  });

  it('읽을 수 없는 시각으로는 권한을 열지 않는다', () => {
    expect(grantActive({ until: 'yesterday' }, NOW)).toBe(false);
  });
});

describe('withGrant — 스토어 권한에 부여를 얹는다', () => {
  it('무료 계정에 부여가 있으면 프리미엄이 된다', () => {
    expect(withGrant(FREE, { until: null }, NOW)).toEqual({
      premium: true,
      plan: null,
      expiresAt: null,
    });
  });

  it('부여로 열린 권한은 요금제가 없다 — 화면이 증정임을 알아본다', () => {
    expect(withGrant(FREE, { until: '2027-01-01T00:00:00.000Z' }, NOW).plan).toBeNull();
  });

  it('구매가 이긴다 — 돈을 낸 사람의 요금제를 덮지 않는다', () => {
    expect(withGrant(PAID, { until: null }, NOW)).toEqual(PAID);
  });

  it('부여가 없으면 그대로 둔다', () => {
    expect(withGrant(FREE, null, NOW)).toEqual(FREE);
  });

  it('지난 부여는 아무것도 열지 않는다', () => {
    expect(withGrant(FREE, { until: '2020-01-01T00:00:00.000Z' }, NOW)).toEqual(FREE);
  });

  it('grantOnly는 부여만으로 센다', () => {
    expect(grantOnly({ until: null }, NOW).premium).toBe(true);
    expect(grantOnly(null, NOW)).toEqual(FREE);
  });
});
