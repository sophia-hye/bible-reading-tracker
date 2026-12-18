// 쌓인 QT를 다루는 규칙 — 순수 함수 (Domain). FR-30.
//
// QT는 거의 지우지 않는다. 날마다 쓰면 한 해에 365편이 쌓이고 그게 계속 누적된다.
// 목록 자체는 그 무게를 견딘다 — qt_entry에 (user_id, qt_on DESC) 인덱스가 있고
// FlatList는 보이는 것만 그린다. 깨지는 것은 **찾기**다: 작년 어느 날 시편 23편으로
// 쓴 글을 찾으려면 스크롤밖에 없다. 30편일 때는 안 보이다가 300편에서 드러난다.
//
// 그래서 목록을 뒤집지 않고(가장 자주 하는 일은 "오늘 쓰고 며칠 전 것 보기"다)
// 들어갈 길을 낸다 — 달로 묶어 보여 주고, 글자로 찾고, 지난 해 오늘을 되짚는다.

/** 달로 묶은 한 덩어리. SectionList가 그대로 받는 모양이다 */
export interface QtMonthSection<T> {
  /** YYYY-MM — 화면에서 locale에 맞게 푼다(도메인은 말을 들고 있지 않는다) */
  readonly month: string;
  readonly data: T[];
}

/** QT 한 편에서 글자로 찾을 수 있는 칸들 */
interface QtSearchable {
  qtOn: string;
  verseRef?: string;
  title?: string;
  summary?: string;
  question?: string;
  body?: string;
  application?: string;
  prayer?: string;
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * 달로 묶는다. 최근 달이 앞, 달 안에서도 최근 날짜가 앞이다.
 *
 * 들어온 차례를 믿지 않고 여기서 다시 세운다 — 호출부가 어디서 읽어 오든
 * 머리글 아래 차례가 뒤집히는 일이 없도록.
 *
 * 날짜 모양이 아닌 행은 버린다. 그런 행이 섞이면 머리글이 빈 칸으로 찍히고,
 * 어느 달에도 속하지 않는 덩어리가 목록 끝에 남는다.
 */
export function groupQtByMonth<T extends { qtOn: string }>(
  entries: readonly T[],
): Array<QtMonthSection<T>> {
  const byMonth = new Map<string, T[]>();
  for (const entry of entries) {
    if (typeof entry.qtOn !== 'string' || !MONTH_RE.test(entry.qtOn)) continue;
    const month = entry.qtOn.slice(0, 7);
    const bucket = byMonth.get(month);
    if (bucket === undefined) byMonth.set(month, [entry]);
    else bucket.push(entry);
  }
  return [...byMonth.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([month, data]) => ({
      month,
      data: [...data].sort((a, b) => (a.qtOn < b.qtOn ? 1 : a.qtOn > b.qtOn ? -1 : 0)),
    }));
}

/** 찾는 말을 비교할 수 있는 모양으로 — 대소문자와 겹친 공백을 지운다 */
function flatten(raw: string | undefined): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().toLowerCase() : '';
}

/**
 * 글자로 추린다. 일곱 칸 어디에 있든 찾는다 — 구절만 기억나는 날도, 기도에 적은
 * 이름만 기억나는 날도 있다.
 *
 * 찾는 말이 비면 **전부** 준다(0건이 아니다): 검색창을 비우는 것은 목록으로 돌아가는
 * 동작이지 "아무것도 없는 것을 찾는" 동작이 아니다.
 *
 * 차례는 받은 그대로 둔다. 목록은 이미 최근 것부터이고, 찾았다고 그 차례가 바뀌면
 * 어디쯤의 글인지 감을 잃는다.
 */
export function filterQt<T extends QtSearchable>(entries: readonly T[], query: string): T[] {
  const needle = flatten(query);
  if (needle === '') return [...entries];
  return entries.filter((e) =>
    [e.verseRef, e.title, e.summary, e.question, e.body, e.application, e.prayer].some((field) =>
      flatten(field).includes(needle),
    ),
  );
}

/**
 * 지난 해들의 같은 날. 가까운 해부터 준다.
 *
 * 오늘 글과 앞으로의 날짜는 넣지 않는다 — 돌아보는 자리이기 때문이다. 오늘 쓴 글은
 * 지금 화면에 있고, 미래의 글은 되짚을 것이 아니다(기기 시계가 어긋나면 생긴다).
 */
export function sameDayInPastYears<T extends { qtOn: string }>(
  entries: readonly T[],
  today: string,
): T[] {
  if (typeof today !== 'string' || !MONTH_RE.test(today)) return [];
  const monthDay = today.slice(5);
  return entries
    .filter((e) => typeof e.qtOn === 'string' && e.qtOn.slice(5) === monthDay && e.qtOn < today)
    .sort((a, b) => (a.qtOn < b.qtOn ? 1 : a.qtOn > b.qtOn ? -1 : 0));
}
