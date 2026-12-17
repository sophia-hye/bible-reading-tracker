import {
  makeSnippet,
  isSearchable,
  MIN_QUERY,
  normalizeQuery,
  searchChapters,
} from "./verseSearch";
import type { BundledVerse } from "../types/bundledBible";

const ch = (...lines: [number, string][]): readonly BundledVerse[] => lines;

describe("normalizeQuery", () => {
  it("앞뒤 공백을 떼고 소문자로 맞춘다", () => {
    expect(normalizeQuery("  Love  ")).toBe("love");
  });

  it("사이의 여러 공백은 하나로 줄인다", () => {
    // "태초에   하나님이"를 친 사람은 "태초에 하나님이"를 찾는 것이다
    expect(normalizeQuery("태초에   하나님이")).toBe("태초에 하나님이");
  });
});

describe("isSearchable", () => {
  it(`${MIN_QUERY}글자부터 찾는다`, () => {
    expect(isSearchable("")).toBe(false);
    expect(isSearchable("사")).toBe(false);
    expect(isSearchable("사랑")).toBe(true);
  });

  it("공백만 친 것은 찾지 않는다", () => {
    // 한 글자로 성경을 훑으면 수천 절이 걸려 쓸모가 없고 기다리기만 한다
    expect(isSearchable("     ")).toBe(false);
  });
});

describe("searchChapters", () => {
  const chapters = [
    ch(
      [1, "태초에 하나님이 천지를 창조하시니라"],
      [2, "땅이 혼돈하고 공허하며"],
    ),
    ch([1, "하나님이 이르시되 빛이 있으라"]),
  ];

  it("걸린 절의 자리와 본문을 돌려준다", () => {
    const hits = searchChapters(chapters, "하나님이", 1, 100);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({
      bookOrder: 1,
      chapter: 1,
      verse: 1,
      text: "태초에 하나님이 천지를 창조하시니라",
    });
    expect(hits[1]?.chapter).toBe(2);
  });

  it("없으면 빈 목록", () => {
    expect(searchChapters(chapters, "바다", 1, 100)).toEqual([]);
  });

  it("장·절 오름차순을 지킨다", () => {
    const hits = searchChapters(chapters, "하", 1, 100);
    const keys = hits.map((h) => h.chapter * 1000 + h.verse);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
  });

  it("한도에 이르면 거기서 멈춘다", () => {
    // 수천 절이 걸리는 말에도 화면이 멎지 않아야 한다
    expect(searchChapters(chapters, "하", 1, 1)).toHaveLength(1);
  });

  it("한도가 0이면 아무것도 세지 않는다", () => {
    expect(searchChapters(chapters, "하나님이", 1, 0)).toEqual([]);
  });

  it("대소문자를 가리지 않는다", () => {
    const en = [ch([1, "In the beginning God created"])];
    expect(searchChapters(en, "god", 1, 100)).toHaveLength(1);
    expect(searchChapters(en, "GOD", 1, 100)).toHaveLength(1);
  });

  it("비어 있는 장이 섞여 있어도 넘어간다", () => {
    // 역본에 따라 장이 비어 있을 수 있다
    const withGap = [ch(), ch([1, "하나님이"])];
    expect(searchChapters(withGap, "하나님이", 1, 100)[0]?.chapter).toBe(2);
  });
});

describe("makeSnippet", () => {
  const long =
    "가나다라마바사아자차카타파하".repeat(6) +
    "찾는말" +
    "가나다라마바사아자차카타파하".repeat(6);

  it("짧은 글은 그대로 둔다", () => {
    expect(makeSnippet("태초에 하나님이", "하나님이", 24)).toBe(
      "태초에 하나님이",
    );
  });

  it("긴 글은 걸린 자리 둘레만 남기고 양쪽에 말줄임을 붙인다", () => {
    const got = makeSnippet(long, "찾는말", 10);
    expect(got).toContain("찾는말");
    expect(got.startsWith("…")).toBe(true);
    expect(got.endsWith("…")).toBe(true);
    expect(got.length).toBeLessThan(long.length);
  });

  it("글머리에서 걸리면 앞에 말줄임을 붙이지 않는다", () => {
    const got = makeSnippet(
      "찾는말" + "가나다라마바사아자차카타파하".repeat(6),
      "찾는말",
      10,
    );
    expect(got.startsWith("…")).toBe(false);
    expect(got.endsWith("…")).toBe(true);
  });

  it("글끝에서 걸리면 뒤에 말줄임을 붙이지 않는다", () => {
    const got = makeSnippet(
      "가나다라마바사아자차카타파하".repeat(6) + "찾는말",
      "찾는말",
      10,
    );
    expect(got.startsWith("…")).toBe(true);
    expect(got.endsWith("…")).toBe(false);
  });

  it("찾는 말이 없으면 앞부분을 보여 준다", () => {
    const got = makeSnippet(long, "없는말", 10);
    expect(got.startsWith("가나다")).toBe(true);
  });
});
