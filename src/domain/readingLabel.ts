// 읽은 덩이를 사람이 읽는 한 줄로 — 순수 함수 (Domain).
// "시편 1편", "시편 1~3편", "시편 1편 1절~2편 3절".
//
// 책 이름은 밖에서 받는다 — 이름은 역본·언어마다 다르고, 그 표는 화면 쪽(lib/i18n)에 있다.

import type { ReadRange } from './dayLog';

export type LabelLocale = 'ko' | 'en';

/** 시편만 '장'이 아니라 '편'으로 센다 — 한국 교회가 그렇게 읽는다 */
const PSALMS_ORDER = 19;

function labelKo(range: ReadRange, name: string): string {
  const word = range.bookOrder === PSALMS_ORDER ? '편' : '장';
  const { fromChapter, toChapter, fromVerse, toVerse } = range;

  if (fromVerse === null || toVerse === null) {
    return fromChapter === toChapter
      ? `${name} ${fromChapter}${word}`
      : `${name} ${fromChapter}~${toChapter}${word}`;
  }
  if (fromChapter === toChapter) {
    return fromVerse === toVerse
      ? `${name} ${fromChapter}${word} ${fromVerse}절`
      : `${name} ${fromChapter}${word} ${fromVerse}~${toVerse}절`;
  }
  return `${name} ${fromChapter}${word} ${fromVerse}절~${toChapter}${word} ${toVerse}절`;
}

function labelEn(range: ReadRange, name: string): string {
  const { fromChapter, toChapter, fromVerse, toVerse } = range;

  if (fromVerse === null || toVerse === null) {
    return fromChapter === toChapter
      ? `${name} ${fromChapter}`
      : `${name} ${fromChapter}-${toChapter}`;
  }
  if (fromChapter === toChapter) {
    return fromVerse === toVerse
      ? `${name} ${fromChapter}:${fromVerse}`
      : `${name} ${fromChapter}:${fromVerse}-${toVerse}`;
  }
  return `${name} ${fromChapter}:${fromVerse}-${toChapter}:${toVerse}`;
}

/** 읽은 덩이 한 줄. name은 그 언어로 옮긴 책 이름이다 */
export function rangeLabel(range: ReadRange, name: string, locale: LabelLocale): string {
  return locale === 'en' ? labelEn(range, name) : labelKo(range, name);
}
