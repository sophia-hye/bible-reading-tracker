// QT 한 편을 밖으로 내보낼 글자로 (Domain). FR-30.
//
// 그룹에 나누는 것(sharedQt.ts)과 다른 일이다. 그쪽은 앱 안에 남고 화면이 머리글을
// 따로 그려 주지만, 여기는 교회 단톡방이나 메모장처럼 **앱 밖**으로 나간다. 받는 쪽에는
// 이 글자밖에 없으므로 구절과 제목도 함께 담는다.
//
// 도메인은 말을 들고 있지 않는다 — 이름표는 i18n 키로 주고 화면이 푼다.

import type { QtFields } from './qt';
import type { SharedQtSection } from './sharedQt';

/** 양식 차례. 나눔(sharedQt)과 달리 구절과 제목이 맨 앞에 들어간다 */
const ORDER: ReadonlyArray<readonly [string, keyof QtFields]> = [
  ['qt.verseLabel', 'verseRef'],
  ['qt.titleLabel', 'title'],
  ['qt.summaryLabel', 'summary'],
  ['qt.questionLabel', 'question'],
  ['qt.bodyLabel', 'body'],
  ['qt.applicationLabel', 'application'],
  ['qt.prayerLabel', 'prayer'],
];

/**
 * 적힌 칸만 양식 차례로 추린다. 다 비면 빈 목록이다.
 *
 * 빈 칸을 빼는 이유: 일곱 칸 가운데 어느 것도 필수가 아니라서(src/domain/qt.ts),
 * 그대로 내보내면 받는 사람 화면에 쓰지 않은 칸의 이름표만 줄줄이 간다.
 */
export function qtTextSections(fields: Partial<QtFields>): SharedQtSection[] {
  const out: SharedQtSection[] = [];
  for (const [labelKey, key] of ORDER) {
    const raw = fields[key];
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text !== '') out.push({ labelKey, text });
  }
  return out;
}
