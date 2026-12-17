// 번들 본문 접근 (Data) — 앱에 함께 배포되는 무료 역본을 읽는다. 네트워크를 쓰지 않는다.
// 책별 JSON은 scripts/build-bible-text.mjs 가 만들고, 출처·무결성은 bible/MANIFEST.json에 적힌다.

import { isBibleVersion, type BibleVersion } from '../types/bible';
import type { BundledBook, BundledVerse, VerseLine } from '../types/bundledBible';
import { KRV_BOOKS } from './bible/krv/index';
import { WEB_BOOKS } from './bible/web/index';

/** 번들 역본 = 읽음 기록의 역본 차원과 같은 식별자를 쓴다 (src/types/bible.ts) */
export type BundledTranslation = BibleVersion;

export interface BundledTranslationMeta {
  id: BundledTranslation;
  /** 역본 선택 UI에 쓰는 이름 */
  label: string;
  /** 성명표시권 이행 — 본문 화면에 그대로 노출한다 */
  attribution: string;
}

/**
 * 번들 역본 목록.
 * 개역한글은 저작재산권이 만료됐으나 인격저작권(성명표시권·동일성유지권)이 남아 있어
 * 출처를 표기하고 본문을 고치지 않는다.
 */
export const BUNDLED_TRANSLATIONS: readonly BundledTranslationMeta[] = [
  { id: 'KRV', label: '개역한글', attribution: '성경전서 개역한글판 © 대한성서공회' },
  { id: 'WEB', label: 'WEB (English)', attribution: 'World English Bible (public domain)' },
];

const LOADERS: Record<BundledTranslation, Record<number, () => BundledBook>> = {
  KRV: KRV_BOOKS,
  WEB: WEB_BOOKS,
};

export function isBundledTranslation(value: string): value is BundledTranslation {
  return isBibleVersion(value);
}

function chapterOf(version: BundledTranslation, bookOrder: number, chapter: number) {
  const load = LOADERS[version][bookOrder];
  if (!load) throw new Error(`번들에 없는 책입니다: ${version} ${bookOrder}권`);
  const verses = load().chapters[chapter - 1];
  if (!verses) throw new Error(`번들에 없는 장입니다: ${version} ${bookOrder}권 ${chapter}장`);
  return verses;
}

/**
 * 한 장의 본문. 호출자가 자유롭게 다룰 수 있도록 매번 새 배열·새 객체로 돌려준다
 * (번들 원본은 공유되므로 그대로 넘기면 바깥에서 고칠 수 있다).
 */
export function getBundledChapter(
  version: BundledTranslation,
  bookOrder: number,
  chapter: number,
): VerseLine[] {
  return chapterOf(version, bookOrder, chapter).map(([verse, text]) => ({ verse, text }));
}

/**
 * 한 권의 본문을 베끼지 않고 그대로 — 찾기처럼 훑기만 하는 쪽을 위한 길.
 *
 * getBundledChapter는 장마다 새 배열을 만든다. 성경 전체를 훑으면 1189번을 베끼는 셈이라
 * 찾을 때마다 쓰레기가 그만큼 쌓인다. 여기서는 번들 원본을 읽기 전용으로 내준다 -
 * 타입이 readonly라 받은 쪽이 고칠 수 없다.
 */
export function bundledChapters(
  version: BundledTranslation,
  bookOrder: number,
): readonly (readonly BundledVerse[])[] {
  const load = LOADERS[version][bookOrder];
  if (!load) throw new Error(`번들에 없는 책입니다: ${version} ${bookOrder}권`);
  return load().chapters;
}

/** 한 장의 절 수 — 장 완독 판정 기준을 만들 때 쓴다 */
export function bundledVerseCount(
  version: BundledTranslation,
  bookOrder: number,
  chapter: number,
): number {
  return chapterOf(version, bookOrder, chapter).length;
}
