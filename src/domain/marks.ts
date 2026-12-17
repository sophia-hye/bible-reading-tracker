// 메모와 하이라이트를 한 줄로 세운다 (Domain).
//
// 왜 날짜가 아니라 성경 순서인가: 사람은 "지난 화요일에 뭘 색칠했지"로 찾지 않고
// "그 구절 어디 있었지"로 찾는다. 날짜는 기억에 남지 않는다.

import type { ChapterNote, VerseHighlight } from "../db/noteRepo";
import type { HighlightColor } from "./note";

/** 본문에 남겨 둔 표식 한 건 — 메모이거나 하이라이트다 */
export type Mark =
  | {
      readonly kind: "note";
      readonly bookOrder: number;
      readonly chapter: number;
      /** 0이면 장 전체 메모 (noteRepo의 WHOLE_CHAPTER) */
      readonly verse: number;
      readonly body: string;
      readonly updatedAt: string;
    }
  | {
      readonly kind: "highlight";
      readonly bookOrder: number;
      readonly chapter: number;
      readonly verse: number;
      readonly color: HighlightColor;
      readonly updatedAt: string;
    };

/** 같은 절에서는 메모가 먼저 — 메모에는 쓴 사람의 말이 있고, 하이라이트는 표시일 뿐이다 */
const KIND_RANK: Record<Mark["kind"], number> = { note: 0, highlight: 1 };

function compare(a: Mark, b: Mark): number {
  return (
    a.bookOrder - b.bookOrder ||
    a.chapter - b.chapter ||
    a.verse - b.verse ||
    KIND_RANK[a.kind] - KIND_RANK[b.kind]
  );
}

/** 둘을 합쳐 성경 차례대로. 받은 목록은 건드리지 않는다 */
export function mergeMarks(
  notes: readonly ChapterNote[],
  highlights: readonly VerseHighlight[],
): Mark[] {
  const marks: Mark[] = [
    ...notes.map(
      (n): Mark => ({
        kind: "note",
        bookOrder: n.bookOrder,
        chapter: n.chapter,
        verse: n.verse,
        body: n.body,
        updatedAt: n.updatedAt,
      }),
    ),
    ...highlights.map(
      (h): Mark => ({
        kind: "highlight",
        bookOrder: h.bookOrder,
        chapter: h.chapter,
        verse: h.verse,
        color: h.color,
        updatedAt: h.updatedAt,
      }),
    ),
  ];
  return marks.sort(compare);
}
