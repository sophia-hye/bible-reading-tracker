import { emptyWidget, widgetSnapshot } from './widgetSnapshot';

const LABELS = {
  title: '성경 통독',
  emptyLabel: '앱에서 통독을 시작해 보세요',
  countLabel: (read: number, total: number) => `${read} / ${total}장`,
  streakLabel: (n: number) => `연속 ${n}일`,
};

const EMPTY = emptyWidget(LABELS);

function snap(input: {
  readChapters: number;
  totalChapters: number;
  streak: number;
  todayLabel?: string;
}) {
  return widgetSnapshot({ ...LABELS, todayLabel: '', ...input });
}

describe('widgetSnapshot', () => {
  it('builds the lines the widget shows', () => {
    const s = snap({
      readChapters: 300,
      totalChapters: 1189,
      streak: 12,
      todayLabel: '창세기 13-15장',
    });
    expect(s).toEqual({
      percent: 25,
      totalChapters: 1189,
      title: '성경 통독',
      countLabel: '300 / 1189장',
      streakLabel: '연속 12일',
      todayLabel: '창세기 13-15장',
      emptyLabel: '앱에서 통독을 시작해 보세요',
    });
  });

  it('rounds the percent to a whole number', () => {
    expect(snap({ readChapters: 1, totalChapters: 1189, streak: 0 }).percent).toBe(0);
    expect(snap({ readChapters: 1189, totalChapters: 1189, streak: 0 }).percent).toBe(100);
  });

  it('never goes over 100 — 2독째 기록이 섞여 들어와도', () => {
    // 위젯은 "지금 회차의 진도"를 보여 준다. 누적이 들어오면 막대가 화면을 넘는다
    const s = snap({ readChapters: 2000, totalChapters: 1189, streak: 0 });
    expect(s.percent).toBe(100);
    // 글자도 가둔 숫자로 만든다 — "2000 / 1189장"은 보여 줄 수 없는 줄이다
    expect(s.countLabel).toBe('1189 / 1189장');
  });

  it('never goes below zero', () => {
    const s = snap({ readChapters: -5, totalChapters: 1189, streak: -3 });
    expect(s.percent).toBe(0);
    expect(s.countLabel).toBe('0 / 1189장');
    expect(s.streakLabel).toBe('');
  });

  it('hides the streak line on day zero', () => {
    expect(snap({ readChapters: 10, totalChapters: 1189, streak: 0 }).streakLabel).toBe('');
  });

  it('falls back to the empty state instead of dividing by zero', () => {
    expect(snap({ readChapters: 0, totalChapters: 0, streak: 0 })).toEqual(EMPTY);
  });

  it('refuses values that are not finite numbers', () => {
    // 위젯은 격리 런타임에서 돌고 오류를 보여 줄 자리가 없다 — NaN이 넘어가면 빈 칸만 남는다
    expect(snap({ readChapters: Number.NaN, totalChapters: 1189, streak: 0 })).toEqual(EMPTY);
    expect(snap({ readChapters: 10, totalChapters: Number.POSITIVE_INFINITY, streak: 0 })).toEqual(
      EMPTY,
    );
  });

  it('keeps the title and the hint in the empty state — 빈 위젯은 고장으로 보인다', () => {
    const s = snap({ readChapters: Number.NaN, totalChapters: 1189, streak: 0 });
    expect(s.title).toBe('성경 통독');
    expect(s.emptyLabel).toBe('앱에서 통독을 시작해 보세요');
  });

  it('floors fractional counts', () => {
    const s = snap({ readChapters: 10.7, totalChapters: 1189, streak: 3.9 });
    expect(s.countLabel).toBe('10 / 1189장');
    expect(s.streakLabel).toBe('연속 3일');
  });

  it('cuts an overlong label — 위젯은 작고 줄바꿈이 없다', () => {
    const s = snap({
      readChapters: 1,
      totalChapters: 1189,
      streak: 0,
      todayLabel: 'ㄱ'.repeat(200),
    });
    expect(s.todayLabel.length).toBeLessThanOrEqual(40);
  });

  it('flattens newlines — 위젯 한 줄에 두 줄을 넣으면 뒤가 잘린다', () => {
    const s = snap({
      readChapters: 1,
      totalChapters: 1189,
      streak: 0,
      todayLabel: '창세기\n1-3장',
    });
    expect(s.todayLabel).toBe('창세기 1-3장');
  });

  it('turns a missing label into an empty string, not "undefined"', () => {
    const s = widgetSnapshot({
      ...LABELS,
      readChapters: 1,
      totalChapters: 1189,
      streak: 0,
      todayLabel: undefined as unknown as string,
    });
    expect(s.todayLabel).toBe('');
  });

  it('empties only the broken line when a label function throws', () => {
    // 번역 키가 빠져도 위젯 전체가 빈 칸이 되지는 않아야 한다
    const s = widgetSnapshot({
      ...LABELS,
      readChapters: 10,
      totalChapters: 1189,
      streak: 3,
      todayLabel: '창세기 1장',
      streakLabel: () => {
        throw new Error('missing key');
      },
    });
    expect(s.streakLabel).toBe('');
    expect(s.percent).toBe(1);
    expect(s.countLabel).toBe('10 / 1189장');
  });
});
