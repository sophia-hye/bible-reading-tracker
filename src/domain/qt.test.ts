import {
  QT_BODY_MAX,
  VERSE_REF_MAX,
  isQtDate,
  isQtEmpty,
  normalizeQtBody,
  normalizeQtFields,
  normalizeQtLine,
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

describe('sortQtDesc', () => {
  it('최근 날짜가 앞에 온다', () => {
    const rows = [{ qtOn: '2026-12-01' }, { qtOn: '2026-12-17' }, { qtOn: '2026-12-09' }];
    expect(sortQtDesc(rows).map((r) => r.qtOn)).toEqual(['2026-12-17', '2026-12-09', '2026-12-01']);
  });

  it('받은 배열을 건드리지 않는다', () => {
    const rows = [{ qtOn: '2026-12-01' }, { qtOn: '2026-12-17' }];
    sortQtDesc(rows);
    expect(rows.map((r) => r.qtOn)).toEqual(['2026-12-01', '2026-12-17']);
  });
});

describe('normalizeQtLine (제목처럼 한 줄로 쓰는 칸)', () => {
  it('줄바꿈을 공백으로 눕힌다', () => {
    expect(normalizeQtLine('첫\n줄', 50)).toBe('첫 줄');
  });

  it('상한을 넘으면 자른다', () => {
    expect(normalizeQtLine('가'.repeat(100), 10)).toHaveLength(10);
  });

  it('문자열이 아니면 빈 값이다', () => {
    expect(normalizeQtLine(undefined as unknown as string, 10)).toBe('');
  });
});

describe('normalizeQtFields', () => {
  const full = {
    verseRef: ' 시편 23:1 ',
    title: ' 나의 목자 ',
    summary: ' 다윗이 하나님을 목자로 고백한다 ',
    question: ' 나는 무엇을 부족하다 여기고 있나 ',
    body: ' 부족함이 없다는 말이 오늘 걸렸다 ',
    application: ' 오늘 하루는 불평을 세지 않기로 한다 ',
    prayer: ' 목자 되신 주님, 오늘도 저를 이끌어 주세요 ',
  };

  it('일곱 칸을 모두 다듬는다', () => {
    expect(normalizeQtFields(full)).toEqual({
      verseRef: '시편 23:1',
      title: '나의 목자',
      summary: '다윗이 하나님을 목자로 고백한다',
      question: '나는 무엇을 부족하다 여기고 있나',
      body: '부족함이 없다는 말이 오늘 걸렸다',
      application: '오늘 하루는 불평을 세지 않기로 한다',
      prayer: '목자 되신 주님, 오늘도 저를 이끌어 주세요',
    });
  });

  it('없는 칸은 빈 값으로 채운다 — 옛 기록에는 뒤에 생긴 칸이 없다', () => {
    expect(normalizeQtFields({ body: '묵상만 있음' })).toEqual({
      verseRef: '',
      title: '',
      summary: '',
      question: '',
      body: '묵상만 있음',
      application: '',
      prayer: '',
    });
  });

  it('질문·묵상·적용·기도는 줄바꿈을 지킨다 — 여러 문단으로 적는 글이다', () => {
    const got = normalizeQtFields({
      question: '하나?\n둘?',
      body: '한 줄\n\n두 줄',
      application: '하나\n둘',
      prayer: '셋\n넷',
    });
    expect(got.question).toBe('하나?\n둘?');
    expect(got.body).toBe('한 줄\n\n두 줄');
    expect(got.application).toBe('하나\n둘');
    expect(got.prayer).toBe('셋\n넷');
  });
});

describe('isQtEmpty', () => {
  it('일곱 칸이 모두 비었으면 빈 QT다', () => {
    expect(isQtEmpty(normalizeQtFields({}))).toBe(true);
    expect(isQtEmpty(normalizeQtFields({ body: '  \n ' }))).toBe(true);
  });

  it('한 칸이라도 적혔으면 빈 QT가 아니다 — 제목만 적어 두고 나가도 남는다', () => {
    expect(isQtEmpty(normalizeQtFields({ title: '나의 목자' }))).toBe(false);
    expect(isQtEmpty(normalizeQtFields({ prayer: '주님' }))).toBe(false);
    expect(isQtEmpty(normalizeQtFields({ verseRef: '시편 23:1' }))).toBe(false);
    // 질문만 적어 두고 묵상은 저녁에 - 그래도 남아야 한다
    expect(isQtEmpty(normalizeQtFields({ question: '나는 무엇을 붙들고 있나?' }))).toBe(false);
  });
});

describe('qtHeading — 일곱 칸', () => {
  it('제목이 있으면 제목이다', () => {
    const got = qtHeading(
      normalizeQtFields({ title: '나의 목자', verseRef: '시편 23:1', body: '본문' }),
      20,
    );
    expect(got).toBe('나의 목자');
  });

  it('제목이 없으면 구절을 쓴다', () => {
    expect(qtHeading(normalizeQtFields({ verseRef: '시편 23:1', body: '본문' }), 20)).toBe(
      '시편 23:1',
    );
  });

  it('제목도 구절도 없으면 묵상 앞머리를 쓴다', () => {
    expect(qtHeading(normalizeQtFields({ body: '오늘은 감사한 하루였다' }), 7)).toBe(
      '오늘은 감사한…',
    );
  });

  it('묵상이 비었으면 적용이라도 쓴다 — 어느 칸이든 적힌 글을 보여 준다', () => {
    expect(qtHeading(normalizeQtFields({ application: '불평을 세지 않기' }), 20)).toBe(
      '불평을 세지 않기',
    );
  });
});
