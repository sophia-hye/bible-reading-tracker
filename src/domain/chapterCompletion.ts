// 장 완독 판정 (Domain) — 읽기 화면과 절 그리드 화면이 같은 규칙을 쓰도록 한 곳에 둔다.

/**
 * 장을 다 읽었는지.
 *
 * 기준 절 수(verse-counts)는 번들 역본 중 절 수가 적은 쪽이라, 역본에 따라 실제로 읽은 절이
 * 기준보다 많을 수 있다(예: 누가복음 17장 개역한글 37절 / 기준 36절). 그래서 "같음"이 아니라
 * "기준 이상"으로 본다. 기준이 0 이하면 판정할 근거가 없으므로 미완독이다.
 */
export function isChapterComplete(readVerseCount: number, requiredVerseCount: number): boolean {
  if (requiredVerseCount <= 0) return false;
  return readVerseCount >= requiredVerseCount;
}
