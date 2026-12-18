import { INTERSTITIAL_COOLDOWN_MS, INTERSTITIAL_DAILY_CAP, NO_ADS_SHOWN } from '../domain/adPolicy';
import { claimInterstitial, loadFrequency } from './adService';
import { createMemoryStore } from './testing/memoryStore';

const NOON = '2026-12-08T12:00:00.000Z';

function later(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

describe('loadFrequency', () => {
  it('starts from nothing shown', async () => {
    await expect(loadFrequency(createMemoryStore())).resolves.toEqual(NO_ADS_SHOWN);
  });

  it('falls back to nothing shown on a broken value', async () => {
    const store = createMemoryStore({ brt_ad_frequency: 'nonsense' });
    await expect(loadFrequency(store)).resolves.toEqual(NO_ADS_SHOWN);
  });

  it('repairs a value of the wrong shape instead of trusting it', async () => {
    const store = createMemoryStore({ brt_ad_frequency: '{"day":7,"shownToday":"many"}' });
    await expect(loadFrequency(store)).resolves.toEqual(NO_ADS_SHOWN);
  });

  it('refuses a day that is not a date — 상한 비교를 건너뛰게 만드는 값', async () => {
    const store = createMemoryStore({
      brt_ad_frequency: '{"day":"someday","shownToday":0,"lastShownAt":null}',
    });
    await expect(loadFrequency(store)).resolves.toEqual(NO_ADS_SHOWN);
  });

  it('survives a storage that cannot be read', async () => {
    const store = createMemoryStore();
    store.failReads();
    await expect(loadFrequency(store)).resolves.toEqual(NO_ADS_SHOWN);
  });
});

describe('claimInterstitial', () => {
  it('grants the first one and remembers it', async () => {
    const store = createMemoryStore();
    await expect(claimInterstitial(store, NOON, false)).resolves.toBe(true);
    await expect(loadFrequency(store)).resolves.toEqual({
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: NOON,
    });
  });

  it('refuses a second one inside the cooldown', async () => {
    const store = createMemoryStore();
    await claimInterstitial(store, NOON, false);
    await expect(claimInterstitial(store, later(NOON, 60_000), false)).resolves.toBe(false);
  });

  it('grants the second one after the cooldown', async () => {
    const store = createMemoryStore();
    await claimInterstitial(store, NOON, false);
    await expect(
      claimInterstitial(store, later(NOON, INTERSTITIAL_COOLDOWN_MS), false),
    ).resolves.toBe(true);
  });

  it('stops at the daily cap however long the day is', async () => {
    const store = createMemoryStore();
    let at = NOON;
    for (let i = 0; i < INTERSTITIAL_DAILY_CAP; i += 1) {
      await expect(claimInterstitial(store, at, false)).resolves.toBe(true);
      at = later(at, INTERSTITIAL_COOLDOWN_MS);
    }
    await expect(
      claimInterstitial(store, later(at, INTERSTITIAL_COOLDOWN_MS), false),
    ).resolves.toBe(false);
  });

  it('grants none to a premium user and records nothing', async () => {
    const store = createMemoryStore();
    await expect(claimInterstitial(store, NOON, true)).resolves.toBe(false);
    await expect(loadFrequency(store)).resolves.toEqual(NO_ADS_SHOWN);
  });

  it('refuses when the count cannot be written — 못 센 광고를 띄우지 않는다', async () => {
    const store = createMemoryStore();
    store.failWrites();
    await expect(claimInterstitial(store, NOON, false)).resolves.toBe(false);
  });

  it('grants only one when two ask at the same moment — 전면광고 중첩 방지', async () => {
    const store = createMemoryStore();
    const both = await Promise.all([
      claimInterstitial(store, NOON, false),
      claimInterstitial(store, NOON, false),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    await expect(loadFrequency(store)).resolves.toMatchObject({ shownToday: 1 });
  });

  it('never exceeds the daily cap however many ask at once', async () => {
    const store = createMemoryStore();
    const asks = Array.from({ length: 8 }, () => claimInterstitial(store, NOON, false));
    const granted = (await Promise.all(asks)).filter(Boolean).length;
    // 같은 순간이라 쿨다운 때문에 한 장만 나가야 한다 — 어떤 경우에도 상한을 넘지 않는다
    expect(granted).toBe(1);
    expect(granted).toBeLessThanOrEqual(INTERSTITIAL_DAILY_CAP);
  });

  it('a day that does not exist is thrown away, so the cap still applies', async () => {
    const store = createMemoryStore({
      brt_ad_frequency: `{"day":"2099-99-99","shownToday":0,"lastShownAt":"${NOON}"}`,
    });
    // 검역이 NO_ADS_SHOWN으로 되돌리므로 lastShownAt도 사라진다 → 첫 장은 나간다
    await expect(claimInterstitial(store, NOON, false)).resolves.toBe(true);
    // 그 뒤로는 제대로 센다 — 쿨다운 안이라 더 나가지 않는다
    await expect(claimInterstitial(store, NOON, false)).resolves.toBe(false);
    await expect(loadFrequency(store)).resolves.toEqual({
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: NOON,
    });
  });
});
