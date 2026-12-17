import { SEARCH_LIMIT, searchBible } from "./bibleSearch";
import type { VerseHit } from "../src/domain/verseSearch";

/*
  작은 책만 쓴다. 창세기나 요한복음을 올리면 번들 JSON이 워커의 메모리를 삼켜
  다른 스위트까지 함께 죽는다(SIGSEGV). 여기서 볼 것은 "진짜 본문을 받은 차례대로,
  멈춤과 한도를 지키며 훑는가"이고, 그것은 한 장짜리 책으로도 똑같이 드러난다.

  오바댜(31): 1장 21절, '여호와'가 7절에 있고 '사랑'은 없다.
  유다서(65): 1장 25절, '사랑'이 6절에 있고 '여호와'는 없다.
  '그들'은 두 권에 다 있다(31권 3절, 65권 1절).
*/
const OBADIAH = 31;
const JUDE = 65;

async function runSearch(
  needle: string,
  orders: number[],
  limit = SEARCH_LIMIT,
  stopAfterBooks = Infinity,
): Promise<{ hits: VerseHit[]; booksDone: number }> {
  const hits: VerseHit[] = [];
  let booksDone = 0;
  await searchBible("KRV", needle, orders, limit, {
    onBook: (found, done) => {
      hits.push(...found);
      booksDone = done;
    },
    cancelled: () => booksDone >= stopAfterBooks,
  });
  return { hits, booksDone };
}

describe("searchBible (번들 본문)", () => {
  it("아는 절을 찾아낸다", async () => {
    const { hits } = await runSearch("오바댜의 묵시", [OBADIAH]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ bookOrder: OBADIAH, chapter: 1, verse: 1 });
    expect(hits[0]?.text).toContain("오바댜의 묵시");
  });

  it("없는 말이면 빈 결과", async () => {
    expect((await runSearch("컴퓨터프로그래밍", [OBADIAH, JUDE])).hits).toEqual(
      [],
    );
  });

  it("그 권에 없는 말은 그 권에서 걸리지 않는다", async () => {
    const { hits } = await runSearch("여호와", [OBADIAH, JUDE]);
    expect(hits).toHaveLength(7);
    expect(hits.every((h) => h.bookOrder === OBADIAH)).toBe(true);
  });

  it("절 오름차순으로 모은다", async () => {
    const verses = (await runSearch("사랑", [JUDE])).hits.map((h) => h.verse);
    expect([...verses].sort((a, b) => a - b)).toEqual(verses);
  });

  it("여러 권을 받은 차례대로 훑는다", async () => {
    const { hits } = await runSearch("그들", [JUDE, OBADIAH]);
    // 유다서를 먼저 받았으므로 그쪽이 앞에 온다 (정경 순서라면 오바댜가 먼저다)
    expect(hits[0]?.bookOrder).toBe(JUDE);
    expect(hits.some((h) => h.bookOrder === OBADIAH)).toBe(true);
  });

  it("한도를 채우면 남은 권을 훑지 않는다", async () => {
    const { hits, booksDone } = await runSearch("여호와", [OBADIAH, JUDE], 3);
    expect(hits).toHaveLength(3);
    expect(booksDone).toBe(1);
  });

  it("멈추라고 하면 남은 권을 훑지 않는다", async () => {
    // 한도를 크게 두어, 멈춘 까닭이 "다 모았다"가 아니라 멈춤 신호임을 분명히 한다
    const { booksDone } = await runSearch(
      "그들",
      [OBADIAH, JUDE, 63, 64],
      1_000_000,
      2,
    );
    expect(booksDone).toBe(2);
  });

  it("없는 권이 섞여 있어도 나머지를 찾는다", async () => {
    // 역본에 빠진 책이 있어도 나머지를 못 찾을 까닭은 없다
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const { hits } = await runSearch("여호와", [999, OBADIAH]);
    expect(hits.some((h) => h.bookOrder === OBADIAH)).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("한 권도 주지 않으면 아무 일도 하지 않는다", async () => {
    const { hits, booksDone } = await runSearch("여호와", []);
    expect(hits).toEqual([]);
    expect(booksDone).toBe(0);
  });
});
