import { filterQt, groupQtByMonth, sameDayInPastYears } from './qtList';

const entry = (qtOn: string, over: Record<string, string> = {}) => ({
  qtOn,
  verseRef: '',
  title: '',
  summary: '',
  question: '',
  body: '',
  application: '',
  prayer: '',
  ...over,
});

describe('groupQtByMonth', () => {
  it('같은 달끼리 묶고 최근 달이 앞에 온다', () => {
    const got = groupQtByMonth([
      entry('2026-12-18'),
      entry('2026-12-01'),
      entry('2026-11-30'),
      entry('2025-12-31'),
    ]);
    expect(got.map((s) => s.month)).toEqual(['2026-12', '2026-11', '2025-12']);
    expect(got[0]?.data.map((e) => e.qtOn)).toEqual(['2026-12-18', '2026-12-01']);
  });

  it('달 안에서도 최근 날짜가 앞이다 — 들어온 차례를 믿지 않는다', () => {
    const got = groupQtByMonth([entry('2026-12-01'), entry('2026-12-18')]);
    expect(got[0]?.data.map((e) => e.qtOn)).toEqual(['2026-12-18', '2026-12-01']);
  });

  it('빈 목록은 빈 묶음이다', () => {
    expect(groupQtByMonth([])).toEqual([]);
  });

  it('받은 배열을 건드리지 않는다', () => {
    const input = [entry('2026-11-01'), entry('2026-12-01')];
    groupQtByMonth(input);
    expect(input.map((e) => e.qtOn)).toEqual(['2026-11-01', '2026-12-01']);
  });

  it('날짜 모양이 아닌 행은 버린다 — 머리글이 "undefined"로 찍히면 안 된다', () => {
    expect(groupQtByMonth([entry('2026-13-99'), entry('2026-12-01')]).map((s) => s.month)).toEqual([
      '2026-12',
    ]);
  });
});

describe('filterQt', () => {
  const list = [
    entry('2026-12-18', { verseRef: '시편 23:1', title: '나의 목자', body: '부족함이 없다' }),
    entry('2026-12-17', { verseRef: '요한복음 3:16', question: '사랑이란 무엇인가' }),
    entry('2026-12-16', { prayer: '오늘도 이끌어 주세요' }),
  ];

  it('찾는 말이 없으면 전부 준다', () => {
    expect(filterQt(list, '')).toHaveLength(3);
    expect(filterQt(list, '   ')).toHaveLength(3);
  });

  it('구절로 찾는다', () => {
    expect(filterQt(list, '시편').map((e) => e.qtOn)).toEqual(['2026-12-18']);
  });

  it('일곱 칸 어디에 있든 찾는다 — 질문과 기도까지', () => {
    expect(filterQt(list, '사랑이란').map((e) => e.qtOn)).toEqual(['2026-12-17']);
    expect(filterQt(list, '이끌어').map((e) => e.qtOn)).toEqual(['2026-12-16']);
  });

  it('대소문자와 겹친 공백을 가리지 않는다', () => {
    const en = [entry('2026-12-18', { title: 'My Shepherd' })];
    expect(filterQt(en, '  my   shepherd ')).toHaveLength(1);
  });

  it('찾는 차례를 바꾸지 않는다 — 목록은 최근 것부터다', () => {
    expect(filterQt(list, '').map((e) => e.qtOn)).toEqual([
      '2026-12-18',
      '2026-12-17',
      '2026-12-16',
    ]);
  });

  it('없으면 빈 목록이다', () => {
    expect(filterQt(list, '레위기')).toEqual([]);
  });
});

describe('sameDayInPastYears', () => {
  const list = [
    entry('2026-12-18', { title: '올해' }),
    entry('2025-12-18', { title: '작년' }),
    entry('2024-12-18', { title: '재작년' }),
    entry('2025-12-17', { title: '하루 어긋남' }),
  ];

  it('지난 해의 같은 날만, 가까운 해부터 준다', () => {
    expect(sameDayInPastYears(list, '2026-12-18').map((e) => e.title)).toEqual(['작년', '재작년']);
  });

  it('오늘 글은 넣지 않는다 — 돌아보는 자리다', () => {
    expect(sameDayInPastYears(list, '2026-12-18').map((e) => e.qtOn)).not.toContain('2026-12-18');
  });

  it('앞으로의 날짜는 넣지 않는다', () => {
    expect(sameDayInPastYears(list, '2024-12-18').map((e) => e.title)).toEqual([]);
  });

  it('날짜 모양이 아니면 빈 목록이다', () => {
    expect(sameDayInPastYears(list, '오늘')).toEqual([]);
  });
});
