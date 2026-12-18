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

/**
 * 밖에 보낼 짧은 글. 구절·제목 한 줄과 묵상 한 토막이다.
 *
 * 일곱 칸을 이름표째 내보내면 한 편만도 화면을 가득 채운다 - 단톡방에서는 읽히지 않고,
 * 보내는 사람도 "이걸 이렇게 길게 올려도 되나" 하고 망설인다. 그래서 기본은 짧은 쪽이고,
 * 전부가 필요한 사람은 전체나 PDF를 고른다(화면에서 묻는다).
 *
 * 묵상이 비면 적힌 칸 가운데 앞선 것을 쓴다 - 제목과 기도만 적은 날에도 보낼 것은 있다.
 * 다 비면 빈 글자다. 호출부가 그것을 "보낼 것이 없다"로 읽는다.
 */
export function qtShareBrief(fields: Partial<QtFields>, max: number): string {
  const line = (raw: string | undefined): string =>
    typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  const ref = line(fields.verseRef);
  const title = line(fields.title);
  // 구절과 제목은 한 줄에 붙인다 - 둘 다 짧아서 줄을 따로 쓸 값이 아니다
  const head = ref !== '' && title !== '' ? `${ref} — ${title}` : ref !== '' ? ref : title;

  let text = '';
  for (const candidate of [
    fields.body,
    fields.summary,
    fields.question,
    fields.application,
    fields.prayer,
  ]) {
    // 빈 줄이 거듭되면 채팅에서 여백만 길어진다 - 문단은 살리되 하나로 줄인다
    const cleaned =
      typeof candidate === 'string' ? candidate.replace(/\n{2,}/g, '\n\n').trim() : '';
    if (cleaned !== '') {
      text = cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
      break;
    }
  }

  if (head === '') return text;
  if (text === '') return head;
  return `${head}\n\n${text}`;
}
