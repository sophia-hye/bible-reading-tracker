// 그룹에 나눈 QT (Domain). FR-30.
//
// 개인 QT(src/domain/qt.ts)와 모양이 다르다: 나눈 글에는 글쓴이가 있고 dirty·deleted가 없다.
// 사본이기 때문이다 - 원본은 쓴 사람의 brt_qt에 남고, 그룹에는 올린 그 시점의 글이 간다.
// 그래서 원본을 고쳐도 나눈 글은 그대로다(같은 날 다시 나누면 그때 덮인다).
//
// 서버에서는 brt_post의 kind='qt' 행이고, brt_group_qt로 읽는다.

/** 그룹에 올라온 QT 한 편 */
export interface SharedQt {
  readonly id: string;
  readonly authorId: string;
  /** 글쓴이가 그룹을 나갔으면 null - 글은 남는다 (기도제목과 같은 결) */
  readonly authorNickname: string | null;
  /** 묵상한 날짜(YYYY-MM-DD). 옛 행에는 없을 수 있어 null을 받는다 */
  readonly qtOn: string | null;
  readonly verseRef: string;
  readonly title: string;
  readonly summary: string;
  /** 질문하기 - 묵상 앞에 온다 */
  readonly question: string;
  /** 묵상 */
  readonly body: string;
  readonly application: string;
  readonly prayer: string;
  /** ISO 시각 */
  readonly createdAt: string;
}

/** 화면에 늘어놓을 한 토막 - 이름표는 i18n 키로 준다(도메인은 말을 들고 있지 않는다) */
export interface SharedQtSection {
  readonly labelKey: string;
  readonly text: string;
}

/** 양식 차례. 구절과 제목은 빠진다 - 그 둘은 머리글이라 따로 보여 준다 */
const ORDER: ReadonlyArray<readonly [string, keyof SharedQt]> = [
  ['qt.summaryLabel', 'summary'],
  ['qt.questionLabel', 'question'],
  ['qt.bodyLabel', 'body'],
  ['qt.applicationLabel', 'application'],
  ['qt.prayerLabel', 'prayer'],
];

/**
 * 적힌 칸만 양식 차례로 추린다.
 *
 * 빈 칸을 빼는 이유: 일곱 칸 가운데 어느 것도 필수가 아니라서(src/domain/qt.ts),
 * 그대로 늘어놓으면 쓰지 않은 칸의 이름표만 줄줄이 남는다.
 */
export function sharedQtSections(qt: SharedQt): SharedQtSection[] {
  const out: SharedQtSection[] = [];
  for (const [labelKey, key] of ORDER) {
    const raw = qt[key];
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text !== '') out.push({ labelKey, text });
  }
  return out;
}
