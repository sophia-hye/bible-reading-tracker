// 약관·개인정보처리방침·구독 관리 링크.
//
// 자동 갱신 구독을 파는 화면에는 이용약관(EULA)과 개인정보처리방침 링크가 바이너리 안에
// 있어야 한다(Apple 심사 3.1.2). 없으면 제출 즉시 리젝이다. 구독 관리 링크는 앱 안에
// 해지 경로를 두기 위한 것이고, 플랫폼마다 주소가 다르다.

import Constants from 'expo-constants';
import { Platform } from 'react-native';

function legal(key: 'termsUrl' | 'privacyUrl'): string | null {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined;
  const links = extra?.legal as Record<string, unknown> | undefined;
  const value = links?.[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** 이용약관(EULA) — 기본값은 Apple 표준 EULA */
export function termsUrl(): string | null {
  return legal('termsUrl');
}

/** 개인정보처리방침 — 출시 전 반드시 설정해야 한다 */
export function privacyUrl(): string | null {
  return legal('privacyUrl');
}

/** 스토어의 구독 관리 화면 — 해지는 여기서만 할 수 있다 */
export function manageSubscriptionsUrl(): string {
  return Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions';
}
