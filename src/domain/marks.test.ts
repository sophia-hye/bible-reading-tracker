import { mergeMarks, type Mark } from "./marks";
import type { ChapterNote, VerseHighlight } from "../db/noteRepo";

const note = (
  bookOrder: number,
  chapter: number,
  verse: number,
  body = "메모",
): ChapterNote => ({
  userId: "u",
  bookOrder,
  chapter,
  verse,
  body,
  updatedAt: "2026-12-17T00:00:00.000Z",
});

const hl = (
  bookOrder: number,
  chapter: number,
  verse: number,
): VerseHighlight => ({
  userId: "u",
  bookOrder,
  chapter,
  verse,
  color: "yellow",
  updatedAt: "2026-12-17T00:00:00.000Z",
});

const place = (marks: readonly Mark[]) =>
  marks.map((m) => `${m.kind[0]}${m.bookOrder}:${m.chapter}:${m.verse}`);

describe("mergeMarks", () => {
  it("둘 다 비면 빈 목록", () => {
    expect(mergeMarks([], [])).toEqual([]);
  });

  it("성경 차례대로 늘어놓는다", () => {
    // 날짜가 아니라 성경 순서다 - "그 구절 어디 있었지"로 찾기 때문이다
    const got = mergeMarks([note(43, 3, 16), note(1, 1, 1)], [hl(19, 23, 1)]);
    expect(place(got)).toEqual(["n1:1:1", "h19:23:1", "n43:3:16"]);
  });

  it("같은 절이면 메모가 하이라이트보다 앞", () => {
    // 메모에는 쓴 사람의 말이 들어 있고, 하이라이트는 표시일 뿐이다
    expect(place(mergeMarks([note(1, 1, 1)], [hl(1, 1, 1)]))).toEqual([
      "n1:1:1",
      "h1:1:1",
    ]);
  });

  it("장 전체 메모(verse 0)는 그 장의 맨 앞", () => {
    const got = mergeMarks([note(1, 1, 0), note(1, 1, 5)], [hl(1, 1, 2)]);
    expect(place(got)).toEqual(["n1:1:0", "h1:1:2", "n1:1:5"]);
  });

  it("메모는 글과 함께, 하이라이트는 색과 함께 온다", () => {
    const [a, b] = mergeMarks([note(1, 1, 1, "태초에")], [hl(1, 1, 2)]);
    expect(a).toMatchObject({ kind: "note", body: "태초에" });
    expect(b).toMatchObject({ kind: "highlight", color: "yellow" });
  });

  it("받은 목록을 건드리지 않는다", () => {
    const notes = [note(43, 3, 16), note(1, 1, 1)];
    const highlights = [hl(19, 23, 1)];
    mergeMarks(notes, highlights);
    expect(notes.map((n) => n.bookOrder)).toEqual([43, 1]);
    expect(highlights).toHaveLength(1);
  });

  it("한쪽만 있어도 된다", () => {
    expect(place(mergeMarks([note(1, 1, 1)], []))).toEqual(["n1:1:1"]);
    expect(place(mergeMarks([], [hl(1, 1, 1)]))).toEqual(["h1:1:1"]);
  });

  it("같은 장 안에서 절 번호대로", () => {
    const got = mergeMarks([], [hl(1, 1, 10), hl(1, 1, 2)]);
    expect(place(got)).toEqual(["h1:1:2", "h1:1:10"]);
  });

  it("같은 권 안에서 장 번호대로", () => {
    const got = mergeMarks([note(1, 10, 1), note(1, 2, 1)], []);
    expect(place(got)).toEqual(["n1:2:1", "n1:10:1"]);
  });
});
