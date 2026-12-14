// 앱이 쓰는 말 — 순수 함수 (Domain).
//
// 처음 켠 사람에게 어느 말로 말을 걸지는 **기기가 이미 알고 있다**. 한국어 기기면 한국어로,
// 아니면 영어로 연다. 고르는 화면 자체도 어떤 말로든 쓰여야 하니, 첫 짐작이 맞을수록 좋다.

export type UiLocale = 'ko' | 'en';

export const UI_LOCALES: readonly UiLocale[] = ['ko', 'en'];

/** 그 말을 그 말로 적은 이름. 모르는 말로 "Korean"이라 써 두면 고를 수 없다 */
export const UI_LOCALE_NAMES: Record<UiLocale, string> = {
  ko: '한국어',
  en: 'English',
};

export function isUiLocale(value: unknown): value is UiLocale {
  return value === 'ko' || value === 'en';
}

/**
 * BCP 47 태그(ko, ko-KR, en-US, fr-FR…)에서 앱의 말을 고른다.
 *
 * 한국어가 아니면 영어다 — 셋째 말이 없으므로, 프랑스어 기기에 한국어를 들이미는 것보다
 * 영어가 가깝다. 읽을 수 없는 값이면 한국어로 연다(이 앱이 선 자리가 거기다).
 */
export function localeFromTag(tag: string | null | undefined): UiLocale {
  if (typeof tag !== 'string') return 'ko';
  const trimmed = tag.trim().toLowerCase();
  if (trimmed === '') return 'ko';
  // ko, ko-KR, ko_KR 모두 한국어다. 'kok'(콘칸어)는 아니므로 경계를 본다
  const primary = trimmed.split(/[-_]/)[0];
  if (primary === 'ko') return 'ko';
  return 'en';
}
