// 성취/배지 — 순수 함수 (Domain). 현재 상태로부터 획득 배지를 계산.
//
// **다 모으기 어려워야 한다.** 열두 개짜리 목록은 한두 달이면 바닥이 보이고, 그 뒤로는
// 아무것도 남지 않는다. 그래서 백 개를 계열로 쌓았다 — 쉬운 것은 첫날에, 어려운 것은
// 몇 해에 걸쳐 열리도록.
//
// 계열(group)로 묶는 이유는 화면이다. 백 개를 한 격자에 쏟으면 무엇을 향해 가는지 알 수
// 없다. 묶어 두면 "읽은 날"은 모았고 "회독"은 이제 시작이라는 것이 한눈에 보인다.
//
// 이름과 설명은 두 말을 나란히 들고 다닌다(`BadgeText`). 백 개 × 두 줄을 i18n 사전에 흩어
// 놓으면 문턱과 이름이 멀어져, 문턱을 고칠 때 이름이 따라오지 않는다. 책 이름도 여기에
// 그대로 적는다(`src/data/bibleData`를 끌어오지 않는다) — 도메인은 데이터를 모르는 자리이고,
// 성경 66권의 이름은 바뀌지 않는다.

/** 배지가 쓰는 말. `lib/settings`의 Locale과 같은 모양이되, 도메인은 lib을 모른다 */
export type BadgeLocale = 'ko' | 'en';

export interface BadgeText {
  ko: string;
  en: string;
}

/** 지금 말로 고른다 */
export function badgeText(text: BadgeText, locale: BadgeLocale): string {
  return locale === 'en' ? text.en : text.ko;
}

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

export const BADGE_GROUP_TITLES: Record<BadgeGroup, BadgeText> = {
  chapters: { ko: '쌓은 장', en: 'Chapters Read' },
  streak: { ko: '이어 읽기', en: 'Streaks' },
  days: { ko: '읽은 날', en: 'Days Read' },
  day: { ko: '하루에', en: 'In One Day' },
  books: { ko: '완독한 권', en: 'Books Finished' },
  groups: { ko: '묶음 완독', en: 'Collections' },
  cycles: { ko: '회독', en: 'Times Through' },
  book: { ko: '책마다', en: 'By Book' },
  marks: { ko: '메모와 줄', en: 'Notes and Marks' },
  trail: { ko: '발자취', en: 'Footprints' },
};

export interface BadgeDef {
  key: string;
  name: BadgeText;
  desc: BadgeText;
  group: BadgeGroup;
}

/** 문턱 하나짜리 배지를 만든다 — 계열마다 같은 모양이라 표로 적는다 */
interface Step {
  at: number;
  ko: string;
  en: string;
}

function steps(
  group: BadgeGroup,
  prefix: string,
  unit: (n: number) => BadgeText,
  table: readonly Step[],
): BadgeDef[] {
  return table.map(({ at, ko, en }) => ({
    key: `${prefix}_${at}`,
    name: { ko, en },
    desc: unit(at),
    group,
  }));
}

const CHAPTER_STEPS: readonly Step[] = [
  { at: 1, ko: '첫 걸음', en: 'First Step' },
  { at: 10, ko: '열 장', en: 'Ten Chapters' },
  { at: 30, ko: '한 달 치', en: "A Month's Worth" },
  { at: 70, ko: '일흔 장', en: 'Seventy' },
  { at: 150, ko: '시편만큼', en: 'As Many as Psalms' },
  { at: 300, ko: '삼백 고개', en: 'Three Hundred' },
  { at: 600, ko: '절반의 길', en: 'Halfway' },
  { at: 1189, ko: '전부의 수', en: 'The Whole Count' },
  { at: 2500, ko: '이천오백', en: 'Twenty-Five Hundred' },
  { at: 5000, ko: '오천 장', en: 'Five Thousand' },
  { at: 10000, ko: '만 장의 사람', en: 'Ten Thousand' },
];

const STREAK_STEPS: readonly Step[] = [
  { at: 3, ko: '사흘', en: 'Three Days' },
  { at: 7, ko: '한 주 완주', en: 'A Full Week' },
  { at: 14, ko: '두 주', en: 'Two Weeks' },
  { at: 30, ko: '꾸준함의 달인', en: 'A Steady Month' },
  { at: 60, ko: '두 달', en: 'Two Months' },
  { at: 100, ko: '백 일', en: 'A Hundred Days' },
  { at: 180, ko: '반 년', en: 'Half a Year' },
  { at: 365, ko: '한 해 내내', en: 'All Year Long' },
  { at: 730, ko: '두 해 내내', en: 'Two Years Long' },
  { at: 1000, ko: '천 일', en: 'A Thousand Days' },
];

const DAY_STEPS: readonly Step[] = [
  { at: 10, ko: '열 날', en: 'Ten Days Read' },
  { at: 30, ko: '서른 날', en: 'Thirty Days Read' },
  { at: 60, ko: '예순 날', en: 'Sixty Days Read' },
  { at: 100, ko: '백 날', en: 'Hundred Days Read' },
  { at: 200, ko: '이백 날', en: 'Two Hundred Days' },
  { at: 365, ko: '삼백예순다섯 날', en: 'Three Sixty-Five' },
  { at: 500, ko: '오백 날', en: 'Five Hundred Days' },
  { at: 1000, ko: '천 날', en: 'A Thousand Days Read' },
];

const BEST_DAY_STEPS: readonly Step[] = [
  { at: 3, ko: '세 장을 앉은자리에', en: 'Three in One Sitting' },
  { at: 5, ko: '다섯 장', en: 'Five in a Day' },
  { at: 10, ko: '열 장을 하루에', en: 'Ten in a Day' },
  { at: 20, ko: '스무 장을 하루에', en: 'Twenty in a Day' },
  { at: 30, ko: '서른 장을 하루에', en: 'Thirty in a Day' },
  { at: 50, ko: '쉰 장을 하루에', en: 'Fifty in a Day' },
];

const BOOK_COUNT_STEPS: readonly Step[] = [
  { at: 1, ko: '첫 책 완독', en: 'First Book' },
  { at: 3, ko: '세 권', en: 'Three Books' },
  { at: 5, ko: '다섯 권', en: 'Five Books' },
  { at: 10, ko: '열 권', en: 'Ten Books' },
  { at: 20, ko: '스무 권', en: 'Twenty Books' },
  { at: 30, ko: '서른 권', en: 'Thirty Books' },
  { at: 39, ko: '서른아홉 권', en: 'Thirty-Nine Books' },
  { at: 50, ko: '쉰 권', en: 'Fifty Books' },
  { at: 60, ko: '예순 권', en: 'Sixty Books' },
  { at: 66, ko: '예순여섯 권 전부', en: 'All Sixty-Six' },
];

const CYCLE_STEPS: readonly Step[] = [
  { at: 1, ko: '통독 완성', en: 'Cover to Cover' },
  { at: 2, ko: '두 번째 바퀴', en: 'Second Lap' },
  { at: 3, ko: '3독의 결심', en: 'Three Times Through' },
  { at: 5, ko: '5독', en: 'Five Times Through' },
  { at: 7, ko: '7독 순례자', en: 'Seven-Time Pilgrim' },
  { at: 10, ko: '10독 마스터', en: 'Ten Times Through' },
  { at: 15, ko: '15독', en: 'Fifteen Times' },
  { at: 20, ko: '20독', en: 'Twenty Times' },
  { at: 30, ko: '30독', en: 'Thirty Times' },
  { at: 50, ko: '50독', en: 'Fifty Times' },
];

const NOTE_STEPS: readonly Step[] = [
  { at: 1, ko: '첫 메모', en: 'First Note' },
  { at: 10, ko: '열 개의 생각', en: 'Ten Thoughts' },
  { at: 30, ko: '서른 개의 생각', en: 'Thirty Thoughts' },
  { at: 100, ko: '백 개의 생각', en: 'A Hundred Thoughts' },
  { at: 300, ko: '삼백 개의 생각', en: 'Three Hundred Thoughts' },
];

const HIGHLIGHT_STEPS: readonly Step[] = [
  { at: 1, ko: '첫 줄', en: 'First Highlight' },
  { at: 10, ko: '열 줄', en: 'Ten Highlights' },
  { at: 30, ko: '서른 줄', en: 'Thirty Highlights' },
  { at: 100, ko: '백 줄', en: 'A Hundred Highlights' },
  { at: 300, ko: '삼백 줄', en: 'Three Hundred Highlights' },
];

/**
 * 묶음 완독. 범위는 성경의 차례 그대로이고 바뀌지 않으므로 수로 적는다.
 * 사도행전(44)은 어느 묶음에도 들지 않는다 — 복음서도 서신도 아니어서, 제 배지로 센다.
 */
interface Group {
  key: string;
  name: BadgeText;
  desc: BadgeText;
  from: number;
  to: number;
}

const BOOK_GROUPS: readonly Group[] = [
  {
    key: 'pentateuch',
    name: { ko: '오경 정복', en: 'The Pentateuch' },
    desc: { ko: '창세기~신명기 완독', en: 'Genesis through Deuteronomy' },
    from: 1,
    to: 5,
  },
  {
    key: 'history',
    name: { ko: '역사서 통과', en: 'The Histories' },
    desc: { ko: '여호수아~에스더 완독', en: 'Joshua through Esther' },
    from: 6,
    to: 17,
  },
  {
    key: 'poetry',
    name: { ko: '시가서 통과', en: 'The Poetry' },
    desc: { ko: '욥기~아가 완독', en: 'Job through Song of Songs' },
    from: 18,
    to: 22,
  },
  {
    key: 'major_prophets',
    name: { ko: '대선지서 통과', en: 'The Major Prophets' },
    desc: { ko: '이사야~다니엘 완독', en: 'Isaiah through Daniel' },
    from: 23,
    to: 27,
  },
  {
    key: 'minor_prophets',
    name: { ko: '소선지서 통과', en: 'The Minor Prophets' },
    desc: { ko: '호세아~말라기 완독', en: 'Hosea through Malachi' },
    from: 28,
    to: 39,
  },
  {
    key: 'gospels',
    name: { ko: '복음서 통과', en: 'The Four Gospels' },
    desc: { ko: '4복음서 완독', en: 'Matthew through John' },
    from: 40,
    to: 43,
  },
  {
    key: 'paul',
    name: { ko: '바울서신 통과', en: "Paul's Letters" },
    desc: { ko: '로마서~빌레몬서 완독', en: 'Romans through Philemon' },
    from: 45,
    to: 57,
  },
  {
    key: 'general_epistles',
    name: { ko: '공동서신 통과', en: 'The General Letters' },
    desc: { ko: '히브리서~유다서 완독', en: 'Hebrews through Jude' },
    from: 58,
    to: 65,
  },
  {
    key: 'ot_done',
    name: { ko: '구약 완독', en: 'The Old Testament' },
    desc: { ko: '구약 39권 완독', en: 'All 39 books of the Old Testament' },
    from: 1,
    to: 39,
  },
  {
    key: 'nt_done',
    name: { ko: '신약 완독', en: 'The New Testament' },
    desc: { ko: '신약 27권 완독', en: 'All 27 books of the New Testament' },
    from: 40,
    to: 66,
  },
];

/** 책 하나를 끝낸 배지. 길이도 성격도 제각각인 스무 권을 고른다 */
interface SingleBook {
  order: number;
  bookKo: string;
  bookEn: string;
  ko: string;
  en: string;
}

const SINGLE_BOOKS: readonly SingleBook[] = [
  { order: 1, bookKo: '창세기', bookEn: 'Genesis', ko: '태초를 지나', en: 'Past the Beginning' },
  { order: 3, bookKo: '레위기', bookEn: 'Leviticus', ko: '레위기를 넘다', en: 'Through Leviticus' },
  { order: 4, bookKo: '민수기', bookEn: 'Numbers', ko: '광야를 건너', en: 'Across the Wilderness' },
  { order: 6, bookKo: '여호수아', bookEn: 'Joshua', ko: '강을 건너', en: 'Across the River' },
  { order: 18, bookKo: '욥기', bookEn: 'Job', ko: '욥의 침묵까지', en: "To Job's Silence" },
  { order: 19, bookKo: '시편', bookEn: 'Psalms', ko: '백오십 편 전부', en: 'All 150 Psalms' },
  { order: 20, bookKo: '잠언', bookEn: 'Proverbs', ko: '잠언을 마치고', en: 'Proverbs Finished' },
  { order: 21, bookKo: '전도서', bookEn: 'Ecclesiastes', ko: '헛됨을 지나', en: 'Past the Vanity' },
  { order: 22, bookKo: '아가', bookEn: 'Song of Songs', ko: '아가를 읽다', en: 'The Song Read' },
  {
    order: 23,
    bookKo: '이사야',
    bookEn: 'Isaiah',
    ko: '이사야 예순여섯 장',
    en: "Isaiah's Sixty-Six",
  },
  {
    order: 24,
    bookKo: '예레미야',
    bookEn: 'Jeremiah',
    ko: '예레미야를 끝까지',
    en: 'Jeremiah to the End',
  },
  { order: 26, bookKo: '에스겔', bookEn: 'Ezekiel', ko: '에스겔을 지나', en: 'Through Ezekiel' },
  { order: 27, bookKo: '다니엘', bookEn: 'Daniel', ko: '다니엘을 읽다', en: 'Daniel Read' },
  { order: 40, bookKo: '마태복음', bookEn: 'Matthew', ko: '마태를 마치고', en: 'Matthew Finished' },
  { order: 43, bookKo: '요한복음', bookEn: 'John', ko: '요한을 마치고', en: 'John Finished' },
  { order: 44, bookKo: '사도행전', bookEn: 'Acts', ko: '사도행전까지', en: 'Through Acts' },
  { order: 45, bookKo: '로마서', bookEn: 'Romans', ko: '로마서를 끝까지', en: 'Romans to the End' },
  {
    order: 58,
    bookKo: '히브리서',
    bookEn: 'Hebrews',
    ko: '히브리서를 지나',
    en: 'Through Hebrews',
  },
  { order: 59, bookKo: '야고보서', bookEn: 'James', ko: '야고보를 읽다', en: 'James Read' },
  {
    order: 66,
    bookKo: '요한계시록',
    bookEn: 'Revelation',
    ko: '마지막 장까지',
    en: 'To the Final Chapter',
  },
];

/** 날짜가 말해 주는 것들 — 꾸준함과 다른 종류의 발자취다 */
const TRAIL_BADGES: readonly BadgeDef[] = [
  {
    key: 'trail_new_year',
    name: { ko: '새해 첫날', en: "New Year's Day" },
    desc: { ko: '1월 1일에 읽기', en: 'Read on January 1' },
    group: 'trail',
  },
  {
    key: 'trail_christmas',
    name: { ko: '성탄절', en: 'Christmas' },
    desc: { ko: '12월 25일에 읽기', en: 'Read on December 25' },
    group: 'trail',
  },
  {
    key: 'trail_weekend',
    name: { ko: '주말 이틀', en: 'Both Weekend Days' },
    desc: { ko: '토요일과 일요일을 잇따라 읽기', en: 'Read a Saturday and the Sunday after' },
    group: 'trail',
  },
  {
    key: 'trail_full_month',
    name: { ko: '한 달 모두', en: 'Every Day of a Month' },
    desc: { ko: '어느 한 달의 모든 날 읽기', en: 'Read every day of one calendar month' },
    group: 'trail',
  },
  {
    key: 'trail_comeback',
    name: { ko: '돌아온 사람', en: 'The Return' },
    desc: { ko: '한 달 넘게 쉬었다가 다시 읽기', en: 'Come back after more than a month away' },
    group: 'trail',
  },
];

/** 하나와 여럿을 가른다 — "1 chapters"는 배지 이름값을 못 한다 */
function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export const BADGES: readonly BadgeDef[] = [
  ...steps(
    'chapters',
    'chapters',
    (n) => ({ ko: `${n}장 읽기`, en: `Read ${n} ${plural(n, 'chapter', 'chapters')}` }),
    CHAPTER_STEPS,
  ),
  ...steps(
    'streak',
    'streak',
    (n) => ({ ko: `${n}일 연속 읽기`, en: `Read ${n} days in a row` }),
    STREAK_STEPS,
  ),
  ...steps('days', 'days', (n) => ({ ko: `${n}일 읽기`, en: `Read on ${n} days` }), DAY_STEPS),
  ...steps(
    'day',
    'bestday',
    (n) => ({ ko: `하루에 ${n}장 읽기`, en: `Read ${n} chapters in one day` }),
    BEST_DAY_STEPS,
  ),
  ...steps(
    'books',
    'books',
    (n) => ({ ko: `${n}권 완독`, en: `${n} ${plural(n, 'book', 'books')} finished` }),
    BOOK_COUNT_STEPS,
  ),
  ...BOOK_GROUPS.map(({ key, name, desc }) => ({ key, name, desc, group: 'groups' as const })),
  ...steps(
    'cycles',
    'cycle',
    (n) => ({
      ko: `성경 ${n}독 완료`,
      en: `Finished the Bible ${n} ${plural(n, 'time', 'times')}`,
    }),
    CYCLE_STEPS,
  ),
  ...SINGLE_BOOKS.map(({ order, bookKo, bookEn, ko, en }) => ({
    key: `book_${order}`,
    name: { ko, en },
    desc: { ko: `${bookKo} 완독`, en: `${bookEn} finished` },
    group: 'book' as const,
  })),
  ...steps(
    'marks',
    'notes',
    (n) => ({ ko: `메모 ${n}개`, en: `${n} ${plural(n, 'note', 'notes')}` }),
    NOTE_STEPS,
  ),
  ...steps(
    'marks',
    'highlights',
    (n) => ({ ko: `하이라이트 ${n}개`, en: `${n} ${plural(n, 'highlight', 'highlights')}` }),
    HIGHLIGHT_STEPS,
  ),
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
  reached(
    earned,
    'bestday',
    BEST_DAY_STEPS,
    input.days.reduce((max, d) => Math.max(max, d.chapters), 0),
  );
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
