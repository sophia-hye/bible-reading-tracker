// 광고 SDK 초기화와 전면광고 노출 (FR-47·48).
//
// "언제·어디에 띄울 수 있는가"는 src/domain/adPolicy.ts와 src/services/adService.ts가
// 판정한다. 이 모듈은 그 판정을 받아 실제로 SDK를 부르는 일만 한다.
//
// SDK를 정적으로 import하지 않는다. 광고·결제는 네이티브 모듈이라 Expo Go에서는 모듈을
// 불러오는 것만으로 터지고, 그러면 광고와 무관한 화면까지 함께 죽는다. 필요할 때 받아 오고
// 실패하면 광고 없이 계속 간다 — 실기기 검증은 EAS 개발 빌드에서 한다.
//
// 추적 권한(ATT) 팝업은 띄우지 않는다. FR-48이 요구하는 `ageRestrictedTreatment: 'child'`는
// 아동 대상 처리 선언이라 광고 식별자 기반 추적이 금지되는데, 추적하지 않으면서 권한을
// 묻는 것은 심사 지적 대상이고 아동 트래픽에서 IDFA를 받으면 COPPA 위반 소지가 있다.

import { AD_REQUEST_CONFIG, isAdAllowed, type AdPlacement } from '../../src/domain/adPolicy';
import { gateLoad } from '../../src/domain/nativeGate';
import { claimInterstitial } from '../../src/services/adService';
import { asyncKeyValue } from '../asyncKeyValue';
import { hasTurboModule } from '../native/available';
import { adUnitId } from './adUnits';
import { ADS_NATIVE_MODULE } from './nativeModuleName';

type AdsSdk = typeof import('react-native-google-mobile-ads');

/** 전면광고를 불러오는 데 이만큼 걸리면 포기한다 — 축하 화면을 붙들고 있지 않는다 */
const LOAD_TIMEOUT_MS = 8000;

let sdk: AdsSdk | null = null;
let sdkMissing = false;

function loadSdk(): AdsSdk | null {
  if (sdk !== null || sdkMissing) return sdk;
  // 네이티브가 실려 있는지 먼저 묻는다. 없는 채로 require하면 SDK가 모듈 수준에서
  // getEnforcing으로 던지고, Metro가 그것을 치명 오류로 먼저 보고한 뒤 호출부에는
  // undefined를 돌려준다 — 그래서 catch로는 막히지 않는다(src/domain/nativeGate.ts).
  sdk = gateLoad<AdsSdk>({
    available: hasTurboModule(ADS_NATIVE_MODULE),
    label: '광고 SDK',
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    load: () => require('react-native-google-mobile-ads') as AdsSdk,
    warn: console.warn,
  });
  if (sdk === null) sdkMissing = true;
  return sdk;
}

let started: Promise<void> | null = null;

/**
 * 광고 SDK를 준비한다. 여러 번 불러도 한 번만 실행된다.
 *
 * 앱 시작을 붙들지 않도록 호출부에서 기다리지 않고 띄워 두는 것을 전제로 한다 —
 * 읽으러 들어온 사용자를 광고 초기화가 막아서는 안 된다.
 */
export function initAds(): Promise<void> {
  if (started !== null) return started;
  started = (async () => {
    const ads = loadSdk();
    if (ads === null) return;
    try {
      await ads.default().setRequestConfiguration({
        maxAdContentRating: AD_REQUEST_CONFIG.maxAdContentRating as never,
        ageRestrictedTreatment: AD_REQUEST_CONFIG.ageRestrictedTreatment as never,
      });
      await ads.default().initialize();
    } catch (error) {
      console.warn('광고 초기화 실패:', error);
    }
  })();
  return started;
}

/** 전면광고 하나를 불러와 띄운다. 띄웠으면 true */
async function showInterstitial(unitId: string): Promise<boolean> {
  await initAds();
  const ads = loadSdk();
  if (ads === null) return false;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (shown: boolean): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (unsubscribe !== null) unsubscribe();
      resolve(shown);
    };

    try {
      const ad = ads.InterstitialAd.createForAdRequest(unitId);
      unsubscribe = ad.addAdEventsListener(({ type }) => {
        if (type === ads.AdEventType.LOADED) {
          // 불러온 즉시 띄운다. 쿨다운·상한은 이미 claimInterstitial이 확인했다
          ad.show().catch((error: unknown) => {
            console.warn('전면광고 노출 실패:', error);
            finish(false);
          });
          return;
        }
        if (type === ads.AdEventType.ERROR) finish(false);
        if (type === ads.AdEventType.CLOSED) finish(true);
      });
      timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
      ad.load();
    } catch (error) {
      console.warn('전면광고 준비 실패:', error);
      finish(false);
    }
  });
}

interface CelebrationAdOptions {
  /** 축하 화면을 닫고 **돌아갈** 화면. 금지 위치면 띄우지 않는다 (FR-47) */
  placement: AdPlacement;
  /** 광고를 띄워야 하는 사용자인가 — 권한 판정이 끝나기 전(`ready` 전)에는 false */
  showsAds: boolean;
}

/**
 * 완독·배지 축하를 닫은 뒤 전면광고를 띄운다 (FR-47).
 *
 * 세 관문을 모두 지나야 한다:
 *   1. `showsAds` — 프리미엄 사용자, 그리고 권한 판정이 끝나지 않은 사용자는 제외
 *   2. `isAdAllowed(placement)` — 본문·QT·기도제목·피드로 돌아가는 길이면 띄우지 않는다
 *   3. `claimInterstitial` — 하루 상한·쿨다운을 확인하고 그 자리에서 기록한다
 *
 * 절대 reject하지 않는다. 호출부가 `void`로 띄워 두기 때문에 여기서 던지면
 * 처리되지 않은 거부(개발 빌드의 레드박스)가 된다.
 */
export async function showCelebrationAd(options: CelebrationAdOptions): Promise<boolean> {
  try {
    if (!options.showsAds) return false;
    if (!isAdAllowed(options.placement)) return false;
    // SDK가 없으면 횟수를 쓰지 않는다 — 띄우지도 못한 광고로 하루 상한을 깎지 않는다
    if (loadSdk() === null) return false;

    const unitId = adUnitId('interstitial');
    // 운영 빌드에 광고 단위 ID가 없으면 띄우지 않는다 — 실사용자에게 테스트 광고를
    // 내보내는 것 자체가 AdMob 정책 위반이고 수익도 0이다
    if (unitId === null) return false;

    if (!(await claimInterstitial(asyncKeyValue, new Date().toISOString(), !options.showsAds))) {
      return false;
    }
    return showInterstitial(unitId);
  } catch (error) {
    console.warn('축하 광고 처리 실패:', error);
    return false;
  }
}
