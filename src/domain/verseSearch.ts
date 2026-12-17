// 본문 찾기 — 순수 함수 (Domain).
// 어느 역본의 어느 책을 훑을지는 부르는 쪽이 정한다. 여기서는 받은 글에서 찾기만 한다.

import type { BundledVerse } from "../types/bundledBible";

/** 찾기 결과 한 줄 */
export interface VerseHit {
  readonly bookOrder: number;
  readonly chapter: number;
  readonly verse: number;
  readonly text: string;
}

/**
 * 이 글자 수부터 찾는다.
 * 한 글자로 성경을 훑으면 수천 절이 걸려 쓸모가 없고, 기다리게만 한다.
 */
export const MIN_QUERY = 2;

/** 찾을 말을 다듬는다 — 앞뒤 공백을 떼고, 사이의 여러 공백은 하나로, 소문자로 */
export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 찾아 볼 만한 말인가 */
export function isSearchable(query: string): boolean {
  return normalizeQuery(query).length >= MIN_QUERY;
}

/**
 * 한 권에서 찾는다 — 받은 본문은 바꾸지 않는다.
 *
 * 받은 말은 여기서 소문자로 맞춘다. 부르는 쪽이 다듬어 오기로 해 두면, 그러지 않은 날
 * 조용히 0건이 나와 "없는 말"과 구별되지 않는다 - 66번 부르는 길이라 작은 일도 쌓이지만,
 * 짧은 말 하나를 소문자로 바꾸는 값은 3만 절을 훑는 값 옆에서 없는 것과 같다.
 *
 * `limit`에 이르면 거기서 멈춘다. 흔한 말은 수천 절이 걸리는데, 그것을 다 모으면
 * 화면이 멎고 쓰는 사람은 어차피 앞쪽 몇 줄만 본다.
 */
export function searchChapters(
  chapters: readonly (readonly BundledVerse[])[],
  needle: string,
  bookOrder: number,
  limit: number,
): VerseHit[] {
  const hits: VerseHit[] = [];
  const wanted = needle.toLowerCase();
  if (limit <= 0 || wanted === "") return hits;
  for (let i = 0; i < chapters.length; i += 1) {
    for (const [verse, text] of chapters[i] ?? []) {
      if (!text.toLowerCase().includes(wanted)) continue;
      hits.push({ bookOrder, chapter: i + 1, verse, text });
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

/**
 * 걸린 자리 둘레만 잘라 보여 준다.
 *
 * 긴 절을 통째로 늘어놓으면 목록에서 어디가 걸렸는지 찾느라 눈이 간다.
 * 찾는 말이 없으면(목록을 다시 그리는 사이 말이 바뀐 경우) 앞부분을 보여 준다.
 */
export function makeSnippet(text: string, needle: string, radius = 24): string {
  const at =
    needle === "" ? -1 : text.toLowerCase().indexOf(needle.toLowerCase());
  if (at === -1)
    return text.length <= radius * 2 ? text : `${text.slice(0, radius * 2)}…`;

  const from = Math.max(0, at - radius);
  const to = Math.min(text.length, at + needle.length + radius);
  const body = text.slice(from, to);
  return `${from > 0 ? "…" : ""}${body}${to < text.length ? "…" : ""}`;
}
