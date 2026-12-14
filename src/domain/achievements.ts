// 성취/배지 — 순수 함수 (Domain). 현재 상태로부터 획득 배지를 계산.
//
// **다 모으기 어려워야 한다.** 열두 개짜리 목록은 한두 달이면 바닥이 보이고, 그 뒤로는
// 아무것도 남지 않는다. 그래서 백 개를 계열로 쌓았다 — 쉬운 것은 첫날에, 어려운 것은
// 몇 해에 걸쳐 열리도록.
//
// 계열(group)로 묶는 이유는 화면이다. 백 개를 한 격자에 쏟으면 무엇을 향해 가는지 알 수
// 없다. 묶어 두면 "읽은 날"은 모았고 "회독"은 이제 시작이라는 것이 한눈에 보인다.
//
// 책 이름은 여기에 그대로 적는다(`src/data/bibleData`를 끌어오지 않는다) — 도메인은 데이터를
// 모르는 자리이고, 성경 66권의 이름은 바뀌지 않는다.

export type BadgeGroup =
  | 'chapters'
  | 'streak'
  | 'days'
  | 'day'
  | 'books'
  | 'groups'
  | 'cycles'
  | 'book'
  | 'marks'
  | 'trail';

export const BADGE_GROUPS: readonly BadgeGroup[] = [
  'chapters',
  'streak',
  'days',
  'day',
  'books',
  'groups',
  'cycles',
  'book',
  'marks',
  'trail',
];

export const BADGE_GROUP_TITLES: Record<BadgeGroup, string> = {
  chapters: '쌓은 장',
  streak: '이어 읽기',
  days: '읽은 날',
  day: '하루에',
  books: '완독한 권',
  groups: '묶음 완독',
  cycles: '회독',
  book: '책마다',
  marks: '메모와 줄',
  trail: '발자취',
};

export interface BadgeDef {
  key: string;
  name: string;
  desc: string;
  group: BadgeGroup;
}

/** 문턱 하나짜리 배지를 만든다 — 계열마다 같은 모양이라 표로 적는다 */
interface Step {
  at: number;
  name: string;
}

function steps(group: BadgeGroup, prefix: string, unit: (n: number) => string, table: readonly Step[]): BadgeDef[] {
  return table.map(({ at, name }) => ({ key: `${prefix}_${at}`, name, desc: unit(at), group }));
}

const CHAPTER_STEPS: readonly Step[] = [
  { at: 1, name: '첫 걸음' },
  { at: 10, name: '열 장' },
  { at: 30, name: '한 달 치' },
  { at: 70, name: '일흔 장' },
  { at: 150, name: '시편만큼' },
  { at: 300, name: '삼백 고개' },
  { at: 600, name: '절반의 길' },
  { at: 1189, name: '전부의 수' },
  { at: 2500, name: '이천오백' },
  { at: 5000, name: '오천 장' },
  { at: 10000, name: '만 장의 사람' },
];

const STREAK_STEPS: readonly Step[] = [
  { at: 3, name: '사흘' },
  { at: 7, name: '한 주 완주' },
  { at: 14, name: '두 주' },
  { at: 30, name: '꾸준함의 달인' },
  { at: 60, name: '두 달' },
  { at: 100, name: '백 일' },
  { at: 180, name: '반 년' },
  { at: 365, name: '한 해 내내' },
  { at: 730, name: '두 해 내내' },
  { at: 1000, name: '천 일' },
];

const DAY_STEPS: readonly Step[] = [
  { at: 10, name: '열 날' },
  { at: 30, name: '서른 날' },
  { at: 60, name: '예순 날' },
  { at: 100, name: '백 날' },
  { at: 200, name: '이백 날' },
  { at: 365, name: '삼백예순다섯 날' },
  { at: 500, name: '오백 날' },
  { at: 1000, name: '천 날' },
];

const BEST_DAY_STEPS: readonly Step[] = [
  { at: 3, name: '세 장을 앉은자리에' },
  { at: 5, name: '다섯 장' },
  { at: 10, name: '열 장을 하루에' },
  { at: 20, name: '스무 장을 하루에' },
  { at: 30, name: '서른 장을 하루에' },
  { at: 50, name: '쉰 장을 하루에' },
];

const BOOK_COUNT_STEPS: readonly Step[] = [
  { at: 1, name: '첫 책 완독' },
  { at: 3, name: '세 권' },
  { at: 5, name: '다섯 권' },
  { at: 10, name: '열 권' },
  { at: 20, name: '스무 권' },
  { at: 30, name: '서른 권' },
  { at: 39, name: '서른아홉 권' },
  { at: 50, name: '쉰 권' },
  { at: 60, name: '예순 권' },
  { at: 66, name: '예순여섯 권 전부' },
];

const CYCLE_STEPS: readonly Step[] = [
  { at: 1, name: '통독 완성' },
  { at: 2, name: '두 번째 바퀴' },
  { at: 3, name: '3독의 결심' },
  { at: 5, name: '5독' },
  { at: 7, name: '7독 순례자' },
  { at: 10, name: '10독 마스터' },
  { at: 15, name: '15독' },
  { at: 20, name: '20독' },
  { at: 30, name: '30독' },
  { at: 50, name: '50독' },
];

const NOTE_STEPS: readonly Step[] = [
  { at: 1, name: '첫 메모' },
  { at: 10, name: '열 개의 생각' },
  { at: 30, name: '서른 개의 생각' },
  { at: 100, name: '백 개의 생각' },
  { at: 300, name: '삼백 개의 생각' },
];

const HIGHLIGHT_STEPS: readonly Step[] = [
  { at: 1, name: '첫 줄' },
  { at: 10, name: '열 줄' },
  { at: 30, name: '서른 줄' },
  { at: 100, name: '백 줄' },
  { at: 300, name: '삼백 줄' },
];

/**
 * 묶음 완독. 범위는 성경의 차례 그대로이고 바뀌지 않으므로 수로 적는다.
 * 사도행전(44)은 어느 묶음에도 들지 않는다 — 복음서도 서신도 아니어서, 제 배지로 센다.
 */
interface Group {
  key: string;
  name: string;
  desc: string;
  from: number;
  to: number;
}

const BOOK_GROUPS: readonly Group[] = [
  { key: 'pentateuch', name: '오경 정복', desc: '창세기~신명기 완독', from: 1, to: 5 },
  { key: 'history', name: '역사서 통과', desc: '여호수아~에스더 완독', from: 6, to: 17 },
  { key: 'poetry', name: '시가서 통과', desc: '욥기~아가 완독', from: 18, to: 22 },
  { key: 'major_prophets', name: '대선지서 통과', desc: '이사야~다니엘 완독', from: 23, to: 27 },
  { key: 'minor_prophets', name: '소선지서 통과', desc: '호세아~말라기 완독', from: 28, to: 39 },
  { key: 'gospels', name: '복음서 통과', desc: '4복음서 완독', from: 40, to: 43 },
  { key: 'paul', name: '바울서신 통과', desc: '로마서~빌레몬서 완독', from: 45, to: 57 },
  { key: 'general_epistles', name: '공동서신 통과', desc: '히브리서~유다서 완독', from: 58, to: 65 },
  { key: 'ot_done', name: '구약 완독', desc: '구약 39권 완독', from: 1, to: 39 },
  { key: 'nt_done', name: '신약 완독', desc: '신약 27권 완독', from: 40, to: 66 },
];

/** 책 하나를 끝낸 배지. 길이도 성격도 제각각인 스무 권을 고른다 */
const SINGLE_BOOKS: ReadonlyArray<{ order: number; book: string; name: string }> = [
  { order: 1, book: '창세기', name: '태초를 지나' },
  { order: 3, book: '레위기', name: '레위기를 넘다' },
  { order: 4, book: '민수기', name: '광야를 건너' },
  { order: 6, book: '여호수아', name: '강을 건너' },
  { order: 18, book: '욥기', name: '욥의 침묵까지' },
  { order: 19, book: '시편', name: '백오십 편 전부' },
  { order: 20, book: '잠언', name: '잠언을 마치고' },
  { order: 21, book: '전도서', name: '헛됨을 지나' },
  { order: 22, book: '아가', name: '아가를 읽다' },
  { order: 23, book: '이사야', name: '이사야 예순여섯 장' },
  { order: 24, book: '예레미야', name: '예레미야를 끝까지' },
  { order: 26, book: '에스겔', name: '에스겔을 지나' },
  { order: 27, book: '다니엘', name: '다니엘을 읽다' },
  { order: 40, book: '마태복음', name: '마태를 마치고' },
  { order: 43, book: '요한복음', name: '요한을 마치고' },
  { order: 44, book: '사도행전', name: '사도행전까지' },
  { order: 45, book: '로마서', name: '로마서를 끝까지' },
  { order: 58, book: '히브리서', name: '히브리서를 지나' },
  { order: 59, book: '야고보서', name: '야고보를 읽다' },
  { order: 66, book: '요한계시록', name: '마지막 장까지' },
];

/** 날짜가 말해 주는 것들 — 꾸준함과 다른 종류의 발자취다 */
const TRAIL_BADGES: readonly BadgeDef[] = [
  { key: 'trail_new_year', name: '새해 첫날', desc: '1월 1일에 읽기', group: 'trail' },
  { key: 'trail_christmas', name: '성탄절', desc: '12월 25일에 읽기', group: 'trail' },
  { key: 'trail_weekend', name: '주말 이틀', desc: '토요일과 일요일을 잇따라 읽기', group: 'trail' },
  { key: 'trail_full_month', name: '한 달 모두', desc: '어느 한 달의 모든 날 읽기', group: 'trail' },
  { key: 'trail_comeback', name: '돌아온 사람', desc: '한 달 넘게 쉬었다가 다시 읽기', group: 'trail' },
];

export const BADGES: readonly BadgeDef[] = [
  ...steps('chapters', 'chapters', (n) => `${n}장 읽기`, CHAPTER_STEPS),
  ...steps('streak', 'streak', (n) => `${n}일 연속 읽기`, STREAK_STEPS),
  ...steps('days', 'days', (n) => `${n}일 읽기`, DAY_STEPS),
  ...steps('day', 'bestday', (n) => `하루에 ${n}장 읽기`, BEST_DAY_STEPS),
  ...steps('books', 'books', (n) => `${n}권 완독`, BOOK_COUNT_STEPS),
  ...BOOK_GROUPS.map(({ key, name, desc }) => ({ key, name, desc, group: 'groups' as const })),
  ...steps('cycles', 'cycle', (n) => `성경 ${n}독 완료`, CYCLE_STEPS),
  ...SINGLE_BOOKS.map(({ order, book, name }) => ({
    key: `book_${order}`,
    name,
    desc: `${book} 완독`,
    group: 'book' as const,
  })),
  ...steps('marks', 'notes', (n) => `메모 ${n}개`, NOTE_STEPS),
  ...steps('marks', 'highlights', (n) => `하이라이트 ${n}개`, HIGHLIGHT_STEPS),
  ...TRAIL_BADGES,
];

/** 하루에 지나간 장 수 */
export interface DayCount {
  /** yyyy-mm-dd */
  date: string;
  chapters: number;
}

export interface BadgeInput {
  /** 지금까지 지나간 장 (역본·회차를 가로지른 수 — 받은 배지는 사라지지 않는다) */
  readCount: number;
  streak: number;
  /** 완독한 권의 차례 번호 */
  completedBooks: ReadonlySet<number>;
  completedCycles: number;
  /** 읽은 날마다 그날의 장 수. 읽은 날 수·하루 최다·발자취가 모두 여기서 나온다 */
  days: readonly DayCount[];
  noteCount: number;
  highlightCount: number;
}

function reached(earned: Set<string>, prefix: string, table: readonly Step[], value: number): void {
  for (const { at } of table) {
    if (value >= at) earned.add(`${prefix}_${at}`);
  }
}

/** 두 날짜가 하루 차이인가. 달·해를 넘는 경우까지 UTC 자정 기준으로 센다 */
function nextDay(earlier: string, later: string): boolean {
  const a = Date.parse(`${earlier}T00:00:00.000Z`);
  const b = Date.parse(`${later}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return b - a === 86_400_000;
}

/** 그 달의 날 수 (UTC) */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 요일 (0=일) */
function weekday(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

/**
 * 날짜가 말해 주는 배지들.
 *
 * 날짜 목록은 **정렬해서** 본다 — 들어오는 순서를 믿으면 "돌아온 사람"이 조회 순서에 따라
 * 붙었다 떨어졌다 한다.
 */
function trailBadges(days: readonly DayCount[], earned: Set<string>): void {
  const dates = [...new Set(days.map((d) => d.date))].sort();
  if (dates.length === 0) return;

  const byMonth = new Map<string, Set<number>>();
  for (const date of dates) {
    if (date.slice(5) === '01-01') earned.add('trail_new_year');
    if (date.slice(5) === '12-25') earned.add('trail_christmas');
    const month = date.slice(0, 7);
    const bucket = byMonth.get(month) ?? new Set<number>();
    bucket.add(Number(date.slice(8, 10)));
    byMonth.set(month, bucket);
  }

  for (let i = 1; i < dates.length; i += 1) {
    const previous = dates[i - 1]!;
    const current = dates[i]!;
    // 토요일(6)에 읽고 다음 날인 일요일(0)에도 읽었는가
    if (weekday(previous) === 6 && nextDay(previous, current)) earned.add('trail_weekend');
    // 한 달 넘게 비었다가 다시 왔는가 — 다그치지 않는 앱이니 돌아온 것을 센다
    const gap = Date.parse(`${current}T00:00:00.000Z`) - Date.parse(`${previous}T00:00:00.000Z`);
    if (gap > 30 * 86_400_000) earned.add('trail_comeback');
  }

  for (const [month, read] of byMonth) {
    const year = Number(month.slice(0, 4));
    const monthNumber = Number(month.slice(5, 7));
    if (read.size === daysInMonth(year, monthNumber)) earned.add('trail_full_month');
  }
}

export function earnedBadges(input: BadgeInput): Set<string> {
  const earned = new Set<string>();

  reached(earned, 'chapters', CHAPTER_STEPS, input.readCount);
  reached(earned, 'streak', STREAK_STEPS, input.streak);
  reached(earned, 'days', DAY_STEPS, new Set(input.days.map((d) => d.date)).size);
  reached(earned, 'bestday', BEST_DAY_STEPS, input.days.reduce((max, d) => Math.max(max, d.chapters), 0));
  reached(earned, 'books', BOOK_COUNT_STEPS, input.completedBooks.size);
  reached(earned, 'cycle', CYCLE_STEPS, input.completedCycles);
  reached(earned, 'notes', NOTE_STEPS, input.noteCount);
  reached(earned, 'highlights', HIGHLIGHT_STEPS, input.highlightCount);

  for (const group of BOOK_GROUPS) {
    let all = true;
    for (let order = group.from; order <= group.to; order += 1) {
      if (!input.completedBooks.has(order)) {
        all = false;
        break;
      }
    }
    if (all) earned.add(group.key);
  }

  for (const { order } of SINGLE_BOOKS) {
    if (input.completedBooks.has(order)) earned.add(`book_${order}`);
  }

  trailBadges(input.days, earned);
  return earned;
}
