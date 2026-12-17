import { ACTIVE_GRACE_MS, expiryOf } from './subscriptionExpiry';

const NOW_MS = Date.parse('2026-12-08T00:00:00.000Z');

describe('expiryOf', () => {
  it('uses the expiry the store gave — iOS', () => {
    const until = Date.parse('2027-01-07T00:00:00.000Z');
    expect(expiryOf(until, NOW_MS)).toBe('2027-01-07T00:00:00.000Z');
  });

  it('writes a grace window when the store gave none — 안드로이드', () => {
    expect(expiryOf(null, NOW_MS)).toBe(new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString());
    expect(expiryOf(undefined, NOW_MS)).toBe(new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString());
  });

  it('treats a nonsense expiry as none', () => {
    expect(expiryOf(0, NOW_MS)).toBe(new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString());
    expect(expiryOf(-1, NOW_MS)).toBe(new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString());
    expect(expiryOf(Number.NaN, NOW_MS)).toBe(new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString());
    expect(expiryOf(Number.POSITIVE_INFINITY, NOW_MS)).toBe(
      new Date(NOW_MS + ACTIVE_GRACE_MS).toISOString(),
    );
  });

  it('refuses to invent an expiry when the clock is unusable', () => {
    // 만료를 못 적은 구독을 보유 목록에 넣으면 영구 구독이 되어 버린다
    expect(expiryOf(null, Number.NaN)).toBeNull();
  });

  it('still uses a real expiry even when the clock is unusable', () => {
    const until = Date.parse('2027-01-07T00:00:00.000Z');
    expect(expiryOf(until, Number.NaN)).toBe('2027-01-07T00:00:00.000Z');
  });

  it('gives a month of slack — 몇 주 오프라인이어도 잠기지 않는다', () => {
    expect(ACTIVE_GRACE_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
