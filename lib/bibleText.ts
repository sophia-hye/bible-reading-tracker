// 본문 로딩 (Application) — 앱에 번들된 무료 역본만 읽는다. 네트워크·캐시를 쓰지 않으므로
// 설치 직후부터 완전 오프라인으로 열람된다. 유료 역본(FR-50)이 붙으면 이 어댑터에서 분기한다.

import {
  BUNDLED_TRANSLATIONS,
  getBundledChapter,
  isBundledTranslation,
  type BundledTranslation,
} from '../src/data/bundledText';
import type { VerseLine } from '../src/types/bundledBible';

export { isBundledTranslation };

export type Translation = BundledTranslation;

export const TRANSLATIONS = BUNDLED_TRANSLATIONS;

/**
 * 저장된 설정값을 번들 역본으로 보정.
 * 0.9.x까지는 영문 역본이 KJV였다 — 번들 역본을 WEB(퍼블릭 도메인)으로 바꿨으므로 그쪽으로 옮긴다.
 */
export function toTranslation(value: string): Translation {
  if (isBundledTranslation(value)) return value;
  return value === 'KJV' ? 'WEB' : 'KRV';
}

/** 한 장의 본문 */
export function loadChapterText(
  version: Translation,
  bookOrder: number,
  chapter: number,
): VerseLine[] {
  return getBundledChapter(version, bookOrder, chapter);
}

/** 역본 표시 이름 (개역한글 / WEB (English)) — 어느 역본의 기록인지 화면에 알린다 */
export function labelFor(version: Translation): string {
  return TRANSLATIONS.find((t) => t.id === version)?.label ?? version;
}

/** 성명표시권 이행용 출처 문구 — 본문 화면에 표시한다 */
export function attributionFor(version: Translation): string {
  return TRANSLATIONS.find((t) => t.id === version)?.attribution ?? '';
}
