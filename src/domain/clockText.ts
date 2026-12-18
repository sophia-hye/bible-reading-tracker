// 시각과 요일의 글자 — 순수 함수 (Domain).
//
// 한국어는 "오후 9:00", 영어는 "9:00 PM"이고 요일의 첫 글자도 다르다. 화면마다 제 배열을
// 들고 있으면 한쪽만 영어가 되는 날이 온다.

import type { UiLocale } from './uiLocale';

/** 월요일부터 — 설정의 reminderDays(0=월)와 같은 차례다 */
const WEEKDAYS: Record<UiLocale, readonly string[]> = {
  ko: ['월', '화', '수', '목', '금', '토', '일'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

/** 월요일을 0으로 센 요일 이름들 */
export function weekdayLabels(locale: UiLocale): readonly string[] {
  return WEEKDAYS[locale] ?? WEEKDAYS.ko;
}

/** 월요일을 0으로 센 요일 하나. 범위를 벗어나면 빈 글자 */
export function weekdayLabel(index: number, locale: UiLocale): string {
  return weekdayLabels(locale)[index] ?? '';
}

/** Date.getDay()(0=일)를 설정의 차례(0=월)로 */
export function mondayIndex(jsDay: number): number {
  return (jsDay + 6) % 7;
}

/** 영어 달 이름 (짧게). Intl 없이도 같은 글자가 나오도록 적어 둔다 */
const MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * '다음 알림'에 적는 때 — '12월 10일(목) 오후 9:00' / 'Dec 10 (Thu) 9:00 PM'.
 *
 * 기기의 시간대로 읽는다(알림이 울리는 시각도 그 시간대다).
 */
export function formatWhen(date: Date, locale: UiLocale): string {
  const weekday = weekdayLabel(mondayIndex(date.getDay()), locale);
  const time = formatTime(
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
    locale,
  );
  if (locale === 'en') {
    return `${MONTHS_EN[date.getMonth()] ?? ''} ${date.getDate()} (${weekday}) ${time}`;
  }
  return `${date.getMonth() + 1}월 ${date.getDate()}일(${weekday}) ${time}`;
}

/** 긴 달 이름 — '완독한 날'처럼 한 줄로 적는 자리에 쓴다 */
const MONTHS_LONG_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** 날 하나 — '2026년 12월 14일' / 'December 14, 2026' */
export function formatDay(date: Date, locale: UiLocale): string {
  if (locale === 'en') {
    return `${MONTHS_LONG_EN[date.getMonth()] ?? ''} ${date.getDate()}, ${date.getFullYear()}`;
  }
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/**
 * 목록 머리글의 달 — 'YYYY-MM'을 받는다.
 *
 * Date를 받지 않는 이유: 부르는 쪽이 들고 있는 것이 날짜가 아니라 묶음의 이름이고,
 * 'YYYY-MM-01'로 되돌리면 시간대에 따라 전달로 밀린다(앱은 UTC 날짜 경계를 쓴다).
 * 모양이 아니면 받은 글자를 그대로 돌려준다 — 머리글이 빈 칸으로 찍히는 것보다 낫다.
 */
export function formatMonth(month: string, locale: UiLocale): string {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return month ?? '';
  const year = month.slice(0, 4);
  const index = Number(month.slice(5, 7)) - 1;
  if (locale === 'en') return `${MONTHS_LONG_EN[index] ?? ''} ${year}`;
  return `${year}년 ${index + 1}월`;
}

/** 숫자로 읽히는 글자만 수로 본다. 빈 글자·공백·글씨는 기본값 */
function numberOr(text: string | undefined, fallback: number): number {
  if (text === undefined || text.trim() === '') return fallback;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

/** 'HH:MM' → '오후 9:00' / '9:00 PM'. 읽을 수 없으면 기본 시각(21:00)으로 본다 */
export function formatTime(hhmm: string, locale: UiLocale): string {
  const [rawHour, rawMinute] = hhmm.split(':');
  // 빈 글자는 Number('')가 0이라 자정으로 둔갑한다 — 숫자인지부터 본다
  const hour = numberOr(rawHour, 21) % 24;
  const minute = Math.min(59, Math.max(0, numberOr(rawMinute, 0)));
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const mm = String(minute).padStart(2, '0');
  if (locale === 'en') return `${h12}:${mm} ${hour < 12 ? 'AM' : 'PM'}`;
  return `${hour < 12 ? '오전' : '오후'} ${h12}:${mm}`;
}
