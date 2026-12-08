import {
  AD_REQUEST_CONFIG,
  INTERSTITIAL_COOLDOWN_MS,
  INTERSTITIAL_DAILY_CAP,
  NO_ADS_SHOWN,
  afterInterstitial,
  canShowInterstitial,
  canShowNative,
  isAdAllowed,
} from './adPolicy';

const NOW = '2026-12-08T12:00:00.000Z';

function minutesBefore(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) - minutes * 60_000).toISOString();
}

describe('isAdAllowed', () => {
  it('allows the two placements the plan names', () => {
    expect(isAdAllowed('celebration')).toBe(true);
    expect(isAdAllowed('stats')).toBe(true);
    expect(isAdAllowed('overview')).toBe(true);
  });

  it('refuses the forbidden placements — 본문·QT·기도제목·피드', () => {
    expect(isAdAllowed('reader')).toBe(false);
    expect(isAdAllowed('qt')).toBe(false);
    expect(isAdAllowed('prayer')).toBe(false);
    expect(isAdAllowed('feed')).toBe(false);
  });

  it('refuses app launch and exit — AdMob 정책', () => {
    expect(isAdAllowed('appOpen')).toBe(false);
    expect(isAdAllowed('appExit')).toBe(false);
  });
});

describe('canShowInterstitial', () => {
  it('shows the first one of the day', () => {
    expect(canShowInterstitial(NO_ADS_SHOWN, NOW, false)).toBe(true);
  });

  it('never shows one to a premium user', () => {
    expect(canShowInterstitial(NO_ADS_SHOWN, NOW, true)).toBe(false);
  });

  it('holds off until the cooldown has passed', () => {
    const justNow = {
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: minutesBefore(NOW, 5),
    };
    expect(canShowInterstitial(justNow, NOW, false)).toBe(false);
  });

  it('shows the second one once the cooldown has passed', () => {
    const earlier = {
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: new Date(Date.parse(NOW) - INTERSTITIAL_COOLDOWN_MS).toISOString(),
    };
    expect(canShowInterstitial(earlier, NOW, false)).toBe(true);
  });

  it('stops at the daily cap', () => {
    const capped = {
      day: '2026-12-08',
      shownToday: INTERSTITIAL_DAILY_CAP,
      lastShownAt: minutesBefore(NOW, 600),
    };
    expect(canShowInterstitial(capped, NOW, false)).toBe(false);
  });

  it('the cap resets on a new day', () => {
    const yesterday = {
      day: '2026-12-07',
      shownToday: INTERSTITIAL_DAILY_CAP,
      lastShownAt: minutesBefore(NOW, 600),
    };
    expect(canShowInterstitial(yesterday, NOW, false)).toBe(true);
  });

  it('the cooldown still applies across midnight', () => {
    const lateLastNight = {
      day: '2026-12-07',
      shownToday: 1,
      lastShownAt: minutesBefore(NOW, 5),
    };
    expect(canShowInterstitial(lateLastNight, NOW, false)).toBe(false);
  });

  it('shows nothing when the clock cannot be read', () => {
    expect(canShowInterstitial(NO_ADS_SHOWN, 'not-a-date', false)).toBe(false);
  });

  it('treats an unreadable last-shown time as a reason to wait', () => {
    const broken = { day: '2026-12-08', shownToday: 1, lastShownAt: 'whenever' };
    expect(canShowInterstitial(broken, NOW, false)).toBe(false);
  });
});

describe('afterInterstitial', () => {
  it('counts the first one of the day', () => {
    expect(afterInterstitial(NO_ADS_SHOWN, NOW)).toEqual({
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: NOW,
    });
  });

  it('counts up within the same day', () => {
    const once = { day: '2026-12-08', shownToday: 1, lastShownAt: minutesBefore(NOW, 60) };
    expect(afterInterstitial(once, NOW).shownToday).toBe(2);
  });

  it('starts over on a new day', () => {
    const yesterday = { day: '2026-12-07', shownToday: 2, lastShownAt: minutesBefore(NOW, 600) };
    expect(afterInterstitial(yesterday, NOW)).toEqual({
      day: '2026-12-08',
      shownToday: 1,
      lastShownAt: NOW,
    });
  });

  it('does not mutate the state it is given', () => {
    const before = { day: '2026-12-08', shownToday: 1, lastShownAt: minutesBefore(NOW, 60) };
    afterInterstitial(before, NOW);
    expect(before.shownToday).toBe(1);
  });

  it('leaves the state alone when the clock cannot be read', () => {
    const before = { day: '2026-12-08', shownToday: 1, lastShownAt: minutesBefore(NOW, 60) };
    expect(afterInterstitial(before, 'not-a-date')).toEqual(before);
  });
});

describe('canShowNative', () => {
  it('shows native ads on the statistics and overview screens', () => {
    expect(canShowNative('stats', false)).toBe(true);
    expect(canShowNative('overview', false)).toBe(true);
  });

  it('shows none to a premium user', () => {
    expect(canShowNative('stats', true)).toBe(false);
  });

  it('shows none in the forbidden places, free or not', () => {
    expect(canShowNative('reader', false)).toBe(false);
    expect(canShowNative('feed', false)).toBe(false);
  });
});

describe('AD_REQUEST_CONFIG', () => {
  it('limits ads to general audiences and tags the app for child treatment (FR-48)', () => {
    expect(AD_REQUEST_CONFIG.maxAdContentRating).toBe('G');
    expect(AD_REQUEST_CONFIG.ageRestrictedTreatment).toBe('child');
  });

  it('holds only the keys the SDK actually forwards', () => {
    // 17.5의 validateAdRequestConfiguration이 추려 넘기는 키만 둔다 — 버려지는 키를
    // 여기 적어 두면 "껐다"는 거짓 안심이 된다
    const forwarded = [
      'maxAdContentRating',
      'ageRestrictedTreatment',
      'tagForChildDirectedTreatment',
      'tagForUnderAgeOfConsent',
      'testDeviceIdentifiers',
    ];
    for (const key of Object.keys(AD_REQUEST_CONFIG)) expect(forwarded).toContain(key);
  });
});
