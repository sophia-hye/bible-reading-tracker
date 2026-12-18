// 광고 단위 ID — app.json의 extra.admob에서 읽는다.
//
// 세 가지를 지킨다:
//   1. 개발 빌드(__DEV__)는 **항상** 구글 테스트 단위를 쓴다. 운영 단위에 개발 중 클릭이
//      쌓이면 무효 트래픽으로 AdMob 계정이 정지된다.
//   2. 운영 빌드에 단위 ID가 없으면 **광고를 띄우지 않는다**(null). 실사용자에게 구글
//      테스트 광고를 내보내는 것은 그 자체로 정책 위반이고 수익도 0이며, AdMob 보고에도
//      잡히지 않아 "광고가 나가는데 수익이 0"인 상태를 오래 눈치채지 못한다.
//   3. 광고 SDK를 정적으로 import하지 않는다 — 모듈을 불러오는 것만으로 네이티브를 찾는다.

import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { adUnitsMissingFor, pickAdUnit } from '../../src/domain/adUnitConfig';
import type { AdUnitKind } from '../../src/domain/adUnitConfig';
import { hasTurboModule } from '../native/available';
import { ADS_NATIVE_MODULE } from './nativeModuleName';

export type { AdUnitKind };

/** 구글이 공개한 테스트 단위 — SDK를 못 불러왔을 때도 ID 자체는 유효하다 */
const FALLBACK_TEST_IDS: Record<AdUnitKind, string> = {
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
  native: 'ca-app-pub-3940256099942544/2247696110',
};

function testId(kind: AdUnitKind): string {
  // SDK가 없는 빌드(Expo Go)에서는 묻지도 않는다 — require 자체가 치명 오류로 보고된다.
  // 아래 폴백은 구글이 공개한 같은 ID이므로 잃는 것이 없다.
  if (!hasTurboModule(ADS_NATIVE_MODULE)) return FALLBACK_TEST_IDS[kind];
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sdk =
      require('react-native-google-mobile-ads') as typeof import('react-native-google-mobile-ads');
    return kind === 'interstitial' ? sdk.TestIds.INTERSTITIAL : sdk.TestIds.NATIVE;
  } catch {
    return FALLBACK_TEST_IDS[kind];
  }
}

/** 이 빌드의 extra.admob — 설정 자체가 없으면 undefined */
function admobExtra(): unknown {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  return extra?.admob;
}

function configured(kind: AdUnitKind): string | null {
  // 단위는 플랫폼마다 다르다 — 고르는 규칙은 src/domain/adUnitConfig가 쥐고 있다
  return pickAdUnit(admobExtra(), Platform.OS, kind);
}

/**
 * 이 종류의 광고 단위 ID. 개발 빌드면 테스트 단위, 운영 빌드에 설정이 없으면 `null`.
 * `null`을 받은 호출부는 그 자리에 광고를 띄우지 않는다.
 */
export function adUnitId(kind: AdUnitKind): string | null {
  if (__DEV__) return testId(kind);
  return configured(kind);
}

/** 지금 보이는 광고가 테스트 광고인가 — 화면에 그렇게 표시하는 근거 */
export function usingTestAds(): boolean {
  return __DEV__;
}

/** 운영 단위가 하나도 설정되지 않았는가 — 출시 전 점검용 표시 */
export function adUnitsMissing(): boolean {
  return !__DEV__ && adUnitsMissingFor(admobExtra(), Platform.OS);
}
