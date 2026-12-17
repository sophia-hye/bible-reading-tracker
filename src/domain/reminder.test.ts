import {
  buildWeeklyTriggers,
  nextOccurrence,
  parseHhmm,
  toExpoWeekday,
  type ReminderConfig,
} from './reminder';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function cfg(patch: Partial<ReminderConfig> = {}): ReminderConfig {
  return { on: true, time: '21:00', days: ALL_DAYS, ...patch };
}

describe('parseHhmm', () => {
  it('HH:MM을 시/분으로 분해한다', () => {
    expect(parseHhmm('21:00')).toEqual({ hour: 21, minute: 0 });
    expect(parseHhmm('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseHhmm('00:00')).toEqual({ hour: 0, minute: 0 });
    expect(parseHhmm('23:59')).toEqual({ hour: 23, minute: 59 });
  });

  it('형식이 잘못되거나 범위를 벗어나면 null', () => {
    expect(parseHhmm('')).toBeNull();
    expect(parseHhmm('21')).toBeNull();
    expect(parseHhmm('9:00 PM')).toBeNull();
    expect(parseHhmm('24:00')).toBeNull();
    expect(parseHhmm('21:60')).toBeNull();
    expect(parseHhmm('-1:00')).toBeNull();
    expect(parseHhmm('ab:cd')).toBeNull();
  });
});

describe('toExpoWeekday', () => {
  it('월(0)~일(6) 인덱스를 expo 규격(1=일요일..7=토요일)으로 변환', () => {
    expect(toExpoWeekday(0)).toBe(2); // 월
    expect(toExpoWeekday(1)).toBe(3); // 화
    expect(toExpoWeekday(2)).toBe(4); // 수
    expect(toExpoWeekday(3)).toBe(5); // 목
    expect(toExpoWeekday(4)).toBe(6); // 금
    expect(toExpoWeekday(5)).toBe(7); // 토
    expect(toExpoWeekday(6)).toBe(1); // 일
  });

  it('범위를 벗어난 인덱스는 null', () => {
    expect(toExpoWeekday(-1)).toBeNull();
    expect(toExpoWeekday(7)).toBeNull();
    expect(toExpoWeekday(1.5)).toBeNull();
  });
});

describe('buildWeeklyTriggers', () => {
  it('매일 설정이면 요일 7개 트리거를 만든다', () => {
    const triggers = buildWeeklyTriggers(cfg());
    expect(triggers).toHaveLength(7);
    expect(triggers.every((t) => t.hour === 21 && t.minute === 0)).toBe(true);
    expect(triggers.map((t) => t.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('선택한 요일만 트리거를 만든다 (월·수·금)', () => {
    const triggers = buildWeeklyTriggers(cfg({ days: [0, 2, 4], time: '07:30' }));
    expect(triggers).toEqual([
      { weekday: 2, hour: 7, minute: 30 },
      { weekday: 4, hour: 7, minute: 30 },
      { weekday: 6, hour: 7, minute: 30 },
    ]);
  });

  it('알림이 꺼져 있으면 빈 배열', () => {
    expect(buildWeeklyTriggers(cfg({ on: false }))).toEqual([]);
  });

  it('요일을 하나도 선택하지 않으면 빈 배열', () => {
    expect(buildWeeklyTriggers(cfg({ days: [] }))).toEqual([]);
  });

  it('시간 형식이 잘못되면 빈 배열', () => {
    expect(buildWeeklyTriggers(cfg({ time: '25:00' }))).toEqual([]);
  });

  it('중복·범위 밖 요일은 정리한다', () => {
    const triggers = buildWeeklyTriggers(cfg({ days: [0, 0, 9, -2, 6] }));
    expect(triggers.map((t) => t.weekday)).toEqual([1, 2]);
  });

  it('원본 days 배열을 변경하지 않는다', () => {
    const days = [4, 0, 2];
    buildWeeklyTriggers(cfg({ days }));
    expect(days).toEqual([4, 0, 2]);
  });
});

describe('nextOccurrence', () => {
  // 2026-12-07은 월요일
  const monday = (h: number, m: number) => new Date(2026, 11, 7, h, m, 0, 0);

  it('오늘이 알림 요일이고 시간이 아직 안 지났으면 오늘', () => {
    const next = nextOccurrence(cfg({ time: '21:00' }), monday(9, 0));
    expect(next).toEqual(monday(21, 0));
  });

  it('오늘 시간이 지났으면 다음 알림 요일로 넘어간다', () => {
    const next = nextOccurrence(cfg({ time: '21:00', days: [0, 3] }), monday(22, 0));
    expect(next).toEqual(new Date(2026, 11, 10, 21, 0, 0, 0)); // 목요일
  });

  it('이번 주에 남은 요일이 없으면 다음 주로 넘어간다', () => {
    const next = nextOccurrence(cfg({ time: '08:00', days: [0] }), monday(9, 0));
    expect(next).toEqual(new Date(2026, 11, 14, 8, 0, 0, 0)); // 다음 월요일
  });

  it('정확히 같은 시각이면 다음 회차로 넘긴다', () => {
    const next = nextOccurrence(cfg({ time: '21:00', days: [0] }), monday(21, 0));
    expect(next).toEqual(new Date(2026, 11, 14, 21, 0, 0, 0));
  });

  it('꺼져 있거나 요일이 없거나 시간이 잘못되면 null', () => {
    expect(nextOccurrence(cfg({ on: false }), monday(9, 0))).toBeNull();
    expect(nextOccurrence(cfg({ days: [] }), monday(9, 0))).toBeNull();
    expect(nextOccurrence(cfg({ time: 'bad' }), monday(9, 0))).toBeNull();
  });
});
