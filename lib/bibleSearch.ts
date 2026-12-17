// 번들 본문 전체를 훑는다 (Infrastructure).
// 찾는 일 자체는 src/domain/verseSearch.ts가 하고, 여기서는 "어느 책을 어떤 차례로,
// 화면을 멈추지 않으면서" 훑을지를 맡는다.

import { bundledChapters } from "../src/data/bundledText";
import { searchChapters, type VerseHit } from "../src/domain/verseSearch";
import type { Translation } from "./bibleText";

/**
 * 한 번에 모을 수 있는 가장 많은 수.
 * '하나님' 같은 말은 수천 절이 걸리는데, 다 모으면 화면이 멎고 쓰는 사람은
 * 어차피 앞쪽만 본다. 끊겼다는 사실은 화면이 알려 준다.
 */
export const SEARCH_LIMIT = 200;

export interface SearchHandlers {
  /** 한 권을 마칠 때마다. hits가 비어 있어도 부른다 - 어디까지 왔는지 알려야 한다 */
  readonly onBook: (hits: VerseHit[], booksDone: number) => void;
  /** 참이면 그 자리에서 멈춘다 - 글자를 더 치면 앞의 찾기는 버린다 */
  readonly cancelled: () => boolean;
}

/**
 * 받은 차례대로 권을 훑는다.
 *
 * 한 권을 마칠 때마다 손을 놓는다(setTimeout 0). 성경 전체를 한 호흡에 훑으면 그동안
 * 글자도 안 써지고 뒤로 가기도 먹지 않는다 - 찾는 동안에도 화면은 살아 있어야 한다.
 *
 * 한 권을 못 읽어도 멈추지 않는다. 역본 하나가 모자라다고 나머지 65권을 못 찾을 까닭은 없다.
 */
export async function searchBible(
  version: Translation,
  needle: string,
  bookOrders: readonly number[],
  limit: number,
  handlers: SearchHandlers,
): Promise<void> {
  let found = 0;
  for (let i = 0; i < bookOrders.length; i += 1) {
    if (handlers.cancelled()) return;

    const order = bookOrders[i]!;
    let hits: VerseHit[] = [];
    try {
      hits = searchChapters(
        bundledChapters(version, order),
        needle,
        order,
        limit - found,
      );
    } catch (error) {
      console.warn(`본문을 읽지 못했습니다: ${version} ${order}권`, error);
    }

    found += hits.length;
    handlers.onBook(hits, i + 1);
    if (found >= limit) return;

    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
