// QT 한 편의 규칙 — 순수 함수 (Domain). FR-30.
//
// QT는 장별 메모(FR-22, src/domain/note.ts)와 다른 것이다. 메모는 읽으면서 장이나 절에
// 붙이는 짧은 기록이고, QT는 **날짜 단위의 글 한 편**이다. 붙는 자리도 쓰는 때도 다르다.
//
// 혼자 쓰는 것이 먼저고 그룹 공유는 선택이다(계획 2.56). 그래서 QT는 그룹을 모른다 —
// 나눌 때 비로소 brt_post에 kind='qt'로 올라간다. 이 파일에는 그룹이 나오지 않는다.
//
// 하루에 한 편이다. 자연 키가 (user_id, qt_on) 하나라서 메모·하이라이트와 똑같은 동기화
// 규칙(LWW + dirty 보호)을 그대로 쓴다. 하루에 둘을 쓰고 싶은 사람은 그날 글을 이어 쓴다 —
// 편을 나누려면 키에 순번이 필요하고, 그러면 머지 규칙이 통째로 달라진다.

/**
 * QT 한 편의 길이 상한.
 *
 * 메모(2000자)보다 넉넉하게 둔다 — 메모는 한 장에 대한 한두 문단이지만 QT는 글 한 편이고,
 * 본문을 옮겨 적고 그 아래 적용을 쓰는 사람이 있다. 상한 자체는 둔다: 없으면 붙여넣기
 * 한 번으로 동기화 payload와 목록 렌더가 함께 무너진다.
 */
export const QT_BODY_MAX = 5000;

/** 말씀 구절 표기의 길이 상한 — 한 줄로 보여 주는 값이다 */
export const VERSE_REF_MAX = 80;

/**
 * 저장할 QT 본문. 빈 글은 null — 호출부는 그것을 "지움"으로 읽는다.
 *
 * 줄바꿈은 지키고 양끝 공백만 덜어낸다(여러 문단으로 적는 글이다). 길면 **자른다** —
 * 거부하면 사용자가 쓴 글을 통째로 잃는다 (normalizeNoteBody와 같은 판단).
 */
export function normalizeQtBody(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  // NUL은 SQLite 텍스트에 섞이면 그 뒤가 잘린다 — 조용히 글을 삼키는 경로다
  const cleaned = raw.replace(/\u0000/g, '').trim();
  if (cleaned.length === 0) return null;
  return cleaned.length > QT_BODY_MAX ? cleaned.slice(0, QT_BODY_MAX) : cleaned;
}

/**
 * 저장할 말씀 구절 표기. 적지 않아도 되므로 빈 값은 빈 문자열이다(null이 아니다) —
 * 구절이 없다고 QT가 지워지는 것은 아니다.
 *
 * 본문과 달리 줄바꿈을 공백으로 눕힌다: 목록과 머리글에 한 줄로 들어가는 값이다.
 * 자유 문자열로 둔다 — "시편 23편 전체"나 "롬 8:28~30"처럼 사람이 쓰는 모양이 다양하고,
 * 책·장·절로 쪼개 두면 그런 표기를 받을 자리가 없다.
 */
export function normalizeVerseRef(raw: string): string {
  if (typeof raw !== 'string') return '';
  const flat = raw
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > VERSE_REF_MAX ? flat.slice(0, VERSE_REF_MAX) : flat;
}

/**
 * QT가 붙는 날짜인가 — YYYY-MM-DD.
 *
 * 모양만 보지 않고 달력에 있는 날인지까지 본다. 2026-02-30은 모양이 맞지만 그런 날은
 * 없고, 그대로 저장하면 목록에서 영영 정렬 끝에 남는 유령 행이 된다.
 * 앱 전체가 UTC 날짜 경계를 쓴다 (src/domain/day.ts).
 */
export function isQtDate(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * 목록 한 줄의 머리글. 구절을 적었으면 구절이, 없으면 본문 앞머리가 제목 노릇을 한다.
 *
 * 둘 다 비면 빈 문자열을 준다 — "제목 없음"을 여기서 정하지 않는다. 그 말은 화면의
 * 것이고(말이 바뀌면 i18n에서 바뀐다), 도메인이 보여 줄 글자를 들고 있을 이유가 없다.
 */
export function qtHeading(entry: { verseRef: string; body: string }, max: number): string {
  const ref = normalizeVerseRef(entry.verseRef);
  if (ref.length > 0) return ref;
  const flat = typeof entry.body === 'string' ? entry.body.replace(/\s+/g, ' ').trim() : '';
  if (flat.length === 0) return '';
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

/** 최근 날짜가 앞에 오도록. 받은 배열은 건드리지 않는다 */
export function sortQtDesc<T extends { qtOn: string }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => (a.qtOn < b.qtOn ? 1 : a.qtOn > b.qtOn ? -1 : 0));
}
