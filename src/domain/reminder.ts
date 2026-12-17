// 매일 읽기 리마인더 스케줄 산정 (FR-09) — 순수 로직, 플랫폼 비종속.
// 설정(요일·시각)을 알림 스케줄러가 쓰는 주간 트리거 목록으로 변환한다.

/** 앱 설정의 리마인더 관련 값만 추린 입력 */
export interface ReminderConfig {
  on: boolean;
  /** 'HH:MM' 24시간 형식 */
  time: string;
  /** 0(월) ~ 6(일) */
  days: number[];
}

/** 주간 반복 트리거 — weekday는 expo-notifications 규격(1=일요일 ~ 7=토요일) */
export interface WeeklyTrigger {
  weekday: number;
  hour: number;
  minute: number;
}

const HHMM_PATTERN = /^([0-9]{2}):([0-9]{2})$/;
const MIN_DAY = 0;
const MAX_DAY = 6;

/** 'HH:MM' → { hour, minute }. 형식·범위가 어긋나면 null */
export function parseHhmm(hhmm: string): { hour: number; minute: number } | null {
  const matched = HHMM_PATTERN.exec(hhmm);
  if (!matched) return null;

  const hour = Number(matched[1]);
  const minute = Number(matched[2]);
  if (hour > 23 || minute > 59) return null;

  return { hour, minute };
}

function isValidDay(day: number): boolean {
  return Number.isInteger(day) && day >= MIN_DAY && day <= MAX_DAY;
}

/** 월=0 기준 요일 인덱스 → expo-notifications weekday(일=1 ~ 토=7). 범위 밖이면 null */
export function toExpoWeekday(day: number): number | null {
  if (!isValidDay(day)) return null;
  return day === MAX_DAY ? 1 : day + 2;
}

/** Date → 월=0 기준 요일 인덱스 */
function mondayFirstIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/**
 * 설정을 주간 트리거 목록으로 변환.
 * 알림이 꺼져 있거나 요일이 없거나 시각이 잘못되면 빈 배열(= 예약할 알림 없음).
 */
export function buildWeeklyTriggers(config: ReminderConfig): WeeklyTrigger[] {
  if (!config.on) return [];

  const time = parseHhmm(config.time);
  if (!time) return [];

  const weekdays = config.days
    .map(toExpoWeekday)
    .filter((weekday): weekday is number => weekday !== null);

  return [...new Set(weekdays)]
    .sort((a, b) => a - b)
    .map((weekday) => ({ weekday, hour: time.hour, minute: time.minute }));
}

/**
 * 다음 알림 시각 (안내 문구용). 예약할 알림이 없으면 null.
 * 실제 발송 시각은 OS 스케줄러가 정하므로 이 값은 표시용이다.
 * 주의: DST 전환일에 건너뛰는 시각(예: 02:30)을 설정하면 로컬 Date 정규화로 1시간 밀려 보일 수 있다(표시 한정, KST는 해당 없음).
 * 기준 시각과 정확히 같으면 이미 지난 것으로 보고 다음 회차를 반환한다.
 */
export function nextOccurrence(config: ReminderConfig, now: Date): Date | null {
  if (!config.on) return null;

  const time = parseHhmm(config.time);
  if (!time) return null;

  const days = new Set(config.days.filter(isValidDay));
  if (days.size === 0) return null;

  const DAYS_IN_WEEK = 7;
  for (let offset = 0; offset <= DAYS_IN_WEEK; offset += 1) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      time.hour,
      time.minute,
      0,
      0,
    );
    if (candidate.getTime() <= now.getTime()) continue;
    if (days.has(mondayFirstIndex(candidate))) return candidate;
  }

  return null;
}
