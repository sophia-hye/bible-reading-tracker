// 하루에 읽은 것을 "어디부터 어디까지"로 묶는다 — 순수 함수 (Domain). 설계 §5.4.
//
// 달력에서 날짜를 누르면 그날 읽은 곳이 나온다. 장을 200개 나열하는 대신 이어진 것끼리
// 묶어서 "시편 1~3편", "시편 1편 1절~2편 3절"처럼 사람이 말하는 모양으로 줄인다.
//
// 묶는 규칙은 하나다: **바로 다음 자리면 잇고, 하나라도 건너뛰었으면 끊는다.** 건너뛴 곳을
// 읽은 것처럼 보이게 하면 기록이 거짓이 된다.

export interface ChapterRead {
  bookOrder: number;
  chapter: number;
}

export interface VerseRead extends ChapterRead {
  verse: number;
}

/** 읽은 한 덩이. 절 단위가 아니면 fromVerse/toVerse는 null이다 */
export interface ReadRange {
  bookOrder: number;
  fromChapter: number;
  fromVerse: number | null;
  toChapter: number;
  toVerse: number | null;
}

/** 장 번호를 기준으로 (책, 장) 오름차순 */
function byChapter(a: ChapterRead, b: ChapterRead): number {
  return a.bookOrder - b.bookOrder || a.chapter - b.chapter;
}

/** 장 단위로 읽은 것을 이어진 덩이로 묶는다 */
export function chapterRanges(reads: readonly ChapterRead[]): ReadRange[] {
  const sorted = [...reads].sort(byChapter);
  const ranges: ReadRange[] = [];
  for (const read of sorted) {
    const last = ranges[ranges.length - 1];
    // 같은 장이 두 번 들어오는 일이 있다(역본이 다르거나 같은 날 다시 체크) — 한 번만 센다
    if (
      last !== undefined &&
      last.bookOrder === read.bookOrder &&
      last.toChapter === read.chapter
    ) {
      continue;
    }
    if (
      last !== undefined &&
      last.bookOrder === read.bookOrder &&
      last.toChapter + 1 === read.chapter
    ) {
      last.toChapter = read.chapter;
      continue;
    }
    ranges.push({
      bookOrder: read.bookOrder,
      fromChapter: read.chapter,
      fromVerse: null,
      toChapter: read.chapter,
      toVerse: null,
    });
  }
  return ranges;
}

/**
 * 절 단위로 읽은 것을 이어진 덩이로 묶는다.
 *
 * 장을 넘겨 잇는 것은 **앞 장을 끝까지 읽었을 때만**이다. 그래서 그 장의 마지막 절 번호를
 * 받는다(절 수를 모르는 장은 0을 주면 잇지 않는다).
 */
export function verseRanges(
  reads: readonly VerseRead[],
  lastVerseOf: (bookOrder: number, chapter: number) => number,
): ReadRange[] {
  const sorted = [...reads].sort((a, b) => byChapter(a, b) || a.verse - b.verse);
  const ranges: ReadRange[] = [];
  for (const read of sorted) {
    const last = ranges[ranges.length - 1];
    if (last !== undefined && last.bookOrder === read.bookOrder && last.toVerse !== null) {
      const sameChapterNext = last.toChapter === read.chapter && last.toVerse + 1 === read.verse;
      const sameSpot = last.toChapter === read.chapter && last.toVerse === read.verse;
      const chapterTurn =
        last.toChapter + 1 === read.chapter &&
        read.verse === 1 &&
        lastVerseOf(last.bookOrder, last.toChapter) === last.toVerse;
      if (sameSpot) continue;
      if (sameChapterNext || chapterTurn) {
        last.toChapter = read.chapter;
        last.toVerse = read.verse;
        continue;
      }
    }
    ranges.push({
      bookOrder: read.bookOrder,
      fromChapter: read.chapter,
      fromVerse: read.verse,
      toChapter: read.chapter,
      toVerse: read.verse,
    });
  }
  return ranges;
}
