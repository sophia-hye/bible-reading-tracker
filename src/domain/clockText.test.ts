import {
  formatDay,
  formatMonth,
  formatTime,
  formatWhen,
  mondayIndex,
  weekdayLabel,
  weekdayLabels,
} from './clockText';

describe('formatTime', () => {
  it('한국어는 오전·오후를 앞에 둔다', () => {
    expect(formatTime('21:00', 'ko')).toBe('오후 9:00');
    expect(formatTime('07:05', 'ko')).toBe('오전 7:05');
  });

  it('영어는 AM·PM을 뒤에 둔다', () => {
    expect(formatTime('21:00', 'en')).toBe('9:00 PM');
    expect(formatTime('07:05', 'en')).toBe('7:05 AM');
  });

  it('자정과 정오를 12로 적는다 — 0시는 "0:00"이 아니다', () => {
    expect(formatTime('00:30', 'ko')).toBe('오전 12:30');
    expect(formatTime('00:30', 'en')).toBe('12:30 AM');
    expect(formatTime('12:00', 'en')).toBe('12:00 PM');
  });

  it('읽을 수 없는 값이면 기본 시각으로 본다', () => {
    expect(formatTime('', 'ko')).toBe('오후 9:00');
    expect(formatTime('나중에', 'en')).toBe('9:00 PM');
  });
});

describe('요일', () => {
  it('월요일이 0이다 — 설정의 reminderDays와 같은 차례', () => {
    expect(weekdayLabel(0, 'ko')).toBe('월');
    expect(weekdayLabel(0, 'en')).toBe('Mon');
    expect(weekdayLabel(6, 'ko')).toBe('일');
    expect(weekdayLabel(6, 'en')).toBe('Sun');
  });

  it('두 말 모두 일곱 개다', () => {
    expect(weekdayLabels('ko')).toHaveLength(7);
    expect(weekdayLabels('en')).toHaveLength(7);
  });

  it('범위를 벗어나면 빈 글자', () => {
    expect(weekdayLabel(7, 'ko')).toBe('');
    expect(weekdayLabel(-1, 'en')).toBe('');
  });

  it('Date.getDay()(0=일)를 월요일 기준으로 옮긴다', () => {
    expect(mondayIndex(1)).toBe(0); // 월요일
    expect(mondayIndex(0)).toBe(6); // 일요일
    expect(mondayIndex(6)).toBe(5); // 토요일
  });
});

describe('formatWhen — 다음 알림에 적는 때', () => {
  // 2026-12-10은 목요일
  const when = new Date(2026, 11, 10, 21, 0);

  it('한국어', () => {
    expect(formatWhen(when, 'ko')).toBe('12월 10일(목) 오후 9:00');
  });

  it('영어', () => {
    expect(formatWhen(when, 'en')).toBe('Dec 10 (Thu) 9:00 PM');
  });

  it('1월과 12월을 맞게 적는다 — 달 이름 배열이 한 칸 밀리기 쉽다', () => {
    expect(formatWhen(new Date(2027, 0, 1, 7, 5), 'en')).toBe('Jan 1 (Fri) 7:05 AM');
    expect(formatWhen(new Date(2027, 11, 31, 7, 5), 'en')).toContain('Dec 31');
  });
});

describe('formatDay — 날 하나', () => {
  it('두 말로 적는다', () => {
    const day = new Date(2026, 11, 14);
    expect(formatDay(day, 'ko')).toBe('2026년 12월 14일');
    expect(formatDay(day, 'en')).toBe('December 14, 2026');
  });
});

describe('formatMonth', () => {
  it('한국어는 YYYY년 M월', () => {
    expect(formatMonth('2026-12', 'ko')).toBe('2026년 12월');
    expect(formatMonth('2026-01', 'ko')).toBe('2026년 1월');
  });

  it('영어는 달 이름과 해', () => {
    expect(formatMonth('2026-12', 'en')).toBe('December 2026');
  });

  it('모양이 아니면 받은 글자를 그대로 — 머리글이 비는 것보다 낫다', () => {
    expect(formatMonth('2026-13', 'ko')).toBe('2026-13');
    expect(formatMonth('', 'ko')).toBe('');
  });
});
