// "이 빌드에 그 네이티브 모듈이 실려 있나"를 묻는 얇은 어댑터.
//
// 판단 규칙은 src/domain/nativeGate.ts에 있고, 여기서는 플랫폼에 묻는 일만 한다.
// 어떤 경우에도 던지지 않는다 — 던지면 그 자체가 우리가 막으려던 오류가 된다.

import { requireOptionalNativeModule } from 'expo';
import { TurboModuleRegistry } from 'react-native';

/** react-native 쪽 TurboModule (예: 'RNGoogleMobileAdsModule'). getEnforcing과 달리 없으면 null */
export function hasTurboModule(name: string): boolean {
  try {
    return TurboModuleRegistry.get<object>(name) != null;
  } catch {
    return false;
  }
}

/** Expo 모듈 (예: 'ExpoWidgets'). requireNativeModule과 달리 없으면 null */
export function hasExpoModule(name: string): boolean {
  try {
    return requireOptionalNativeModule(name) != null;
  } catch {
    return false;
  }
}

/**
 * Expo Go에서 돌고 있는가.
 *
 * 모듈 이름으로 물을 수 없는 경우에 쓴다 — react-native-iap은 모듈을 들고 있다가
 * 호출하는 순간 이 전역 플래그를 보고 던지므로, 미리 알아서 부르지 않아야 한다.
 */
export function isExpoGo(): boolean {
  const scope = globalThis as { expo?: { modules?: { ExpoGo?: unknown } } };
  return Boolean(scope.expo?.modules?.ExpoGo);
}
