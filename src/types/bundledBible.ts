// 번들 본문 자료형 — scripts/build-bible-text.mjs 가 만드는 책별 JSON의 모양.

/** [절 번호, 본문]. 장 안에서 절 번호 오름차순이며, 역본에 따라 번호가 비어 있을 수 있다. */
export type BundledVerse = readonly [verse: number, text: string];

/** 한 권. chapters[i]가 (i+1)장이다. */
export interface BundledBook {
  readonly version: string;
  readonly order: number;
  readonly chapters: readonly (readonly BundledVerse[])[];
}

/** 화면·판정 로직이 쓰는 절 한 줄 */
export interface VerseLine {
  verse: number;
  text: string;
}
