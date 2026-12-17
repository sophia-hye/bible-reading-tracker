import {
  QT_BODY_MAX,
  VERSE_REF_MAX,
  isQtDate,
  normalizeQtBody,
  normalizeVerseRef,
  qtHeading,
  sortQtDesc,
} from './qt';

describe('normalizeQtBody', () => {
  it('양끝 공백만 덜어내고 줄바꿈은 지킨다', () => {
    expect(normalizeQtBody('  첫 줄\n\n둘째 줄  ')).toBe('첫 줄\n\n둘째 줄');
  });

  it('빈 글은 null이다 — 호출부가 "지움"으로 읽는다', () => {
    expect(normalizeQtBody('')).toBeNull();
    expect(normalizeQtBody('   \n  ')).toBeNull();
  });

  it('NUL을 걷어낸다 — SQLite 텍스트에서 뒤를 삼킨다', () => {
    expect(normalizeQtBody('앞\u0000뒤')).toBe('앞뒤');
  });

  it('상한을 넘으면 거부하지 않고 자른다 — 쓴 글을 통째로 잃지 않도록', () => {
    const long = 'ㄱ'.repeat(QT_BODY_MAX + 50);
    expect(normalizeQtBody(long)).toHaveLength(QT_BODY_MAX);
  });

  it('문자열이 아니면 null이다', () => {
    expect(normalizeQtBody(42 as unknown as string)).toBeNull();
  });
});

describe('normalizeVerseRef', () => {
  it('줄바꿈을 공백으로 눕히고 겹친 공백을 줄인다 — 한 줄로 보여 주는 값이다', () => {
    expect(normalizeVerseRef(' 요한복음\n3:16  ')).toBe('요한복음 3:16');
  });

  it('비면 빈 문자열이다 — 구절은 적지 않아도 된다', () => {
    expect(normalizeVerseRef('   ')).toBe('');
    expect(normalizeVerseRef(null as unknown as string)).toBe('');
  });

  it('상한을 넘으면 자른다', () => {
    expect(normalizeVerseRef('가'.repeat(VERSE_REF_MAX + 10))).toHaveLength(VERSE_REF_MAX);
  });
});

describe('isQtDate', () => {
  it('YYYY-MM-DD만 받는다', () => {
    expect(isQtDate('2026-12-17')).toBe(true);
    expect(isQtDate('2026-12-7')).toBe(false);
    expect(isQtDate('2026/12/17')).toBe(false);
    expect(isQtDate('')).toBe(false);
    expect(isQtDate(undefined as unknown as string)).toBe(false);
  });

  it('달력에 없는 날은 거른다 — 문자열 모양만 맞는 값이 들어온다', () => {
    expect(isQtDate('2026-13-01')).toBe(false);
    expect(isQtDate('2026-02-30')).toBe(false);
  });
});

describe('qtHeading', () => {
  it('구절을 적었으면 구절이 제목이다', () => {
    expect(qtHeading({ verseRef: '시편 23:1', body: '여호와는 나의 목자시니' }, 20)).toBe(
      '시편 23:1',
    );
  });

  it('구절이 없으면 본문 앞머리를 쓴다', () => {
    expect(qtHeading({ verseRef: '', body: '오늘은 감사한 하루였다' }, 7)).toBe('오늘은 감사한…');
  });

  it('둘 다 비면 빈 문자열이다 — 호출부가 "제목 없음"을 고른다', () => {
    expect(qtHeading({ verseRef: '', body: '' }, 20)).toBe('');
  });
});

describe('sortQtDesc', () => {
  it('최근 날짜가 앞에 온다', () => {
    const rows = [{ qtOn: '2026-12-01' }, { qtOn: '2026-12-17' }, { qtOn: '2026-12-09' }];
    expect(sortQtDesc(rows).map((r) => r.qtOn)).toEqual([
      '2026-12-17',
      '2026-12-09',
      '2026-12-01',
    ]);
  });

  it('받은 배열을 건드리지 않는다', () => {
    const rows = [{ qtOn: '2026-12-01' }, { qtOn: '2026-12-17' }];
    sortQtDesc(rows);
    expect(rows.map((r) => r.qtOn)).toEqual(['2026-12-01', '2026-12-17']);
  });
});
