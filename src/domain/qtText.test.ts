import { qtShareBrief, qtTextSections } from './qtText';

describe('qtTextSections', () => {
  const full = {
    verseRef: '시편 23:1',
    title: '나의 목자',
    summary: '다윗의 고백',
    question: '나는 무엇을 부족하다 여기나',
    body: '부족함이 없다',
    application: '불평을 세지 않기',
    prayer: '이끌어 주세요',
  };

  it('일곱 칸을 양식 차례로 준다 — 구절과 제목까지', () => {
    expect(qtTextSections(full).map((s) => s.labelKey)).toEqual([
      'qt.verseLabel',
      'qt.titleLabel',
      'qt.summaryLabel',
      'qt.questionLabel',
      'qt.bodyLabel',
      'qt.applicationLabel',
      'qt.prayerLabel',
    ]);
  });

  it('빈 칸은 뺀다 — 밖에 내보내는 글에 빈 이름표가 남으면 안 된다', () => {
    const got = qtTextSections({ body: '묵상만 있음' });
    expect(got).toEqual([{ labelKey: 'qt.bodyLabel', text: '묵상만 있음' }]);
  });

  it('공백뿐인 칸도 뺀다', () => {
    expect(qtTextSections({ title: '   \n ', body: '있음' })).toHaveLength(1);
  });

  it('줄바꿈은 지킨다 — 여러 문단으로 적는 글이다', () => {
    expect(qtTextSections({ body: '한 줄\n\n두 줄' })[0]?.text).toBe('한 줄\n\n두 줄');
  });

  it('다 비면 빈 목록이다 — 호출부가 "내보낼 것이 없다"로 읽는다', () => {
    expect(qtTextSections({})).toEqual([]);
  });

  it('나눈 QT와 달리 구절·제목이 들어간다 — 밖에서는 머리글을 따로 그려 주지 않는다', () => {
    const got = qtTextSections({ verseRef: '시편 23:1', title: '나의 목자' });
    expect(got.map((s) => s.text)).toEqual(['시편 23:1', '나의 목자']);
  });
});

describe('qtShareBrief', () => {
  const full = {
    verseRef: '시편 23:1',
    title: '나의 목자',
    summary: '다윗의 고백',
    question: '나는 무엇을 부족하다 여기나',
    body: '부족함이 없다',
    application: '불평을 세지 않기',
    prayer: '이끌어 주세요',
  };

  it('구절·제목·묵상만 쓴다 — 단톡방에서 읽히는 길이로', () => {
    expect(qtShareBrief(full, 200)).toBe('시편 23:1 — 나의 목자\n\n부족함이 없다');
  });

  it('묵상이 길면 자르고 말줄임을 붙인다', () => {
    const got = qtShareBrief({ body: '가'.repeat(50) }, 10);
    expect(got).toBe(`${'가'.repeat(10)}…`);
  });

  it('줄바꿈은 살리되 빈 줄은 하나로 줄인다 — 채팅에서 여백만 길어진다', () => {
    expect(qtShareBrief({ body: '한 줄\n\n\n두 줄' }, 200)).toBe('한 줄\n\n두 줄');
  });

  it('묵상이 없으면 적힌 칸 가운데 앞선 것을 쓴다', () => {
    expect(qtShareBrief({ verseRef: '시편 23:1', prayer: '이끌어 주세요' }, 200)).toBe(
      '시편 23:1\n\n이끌어 주세요',
    );
  });

  it('제목만 있으면 제목 한 줄이다', () => {
    expect(qtShareBrief({ title: '나의 목자' }, 200)).toBe('나의 목자');
  });

  it('구절만 있으면 구절 한 줄이다', () => {
    expect(qtShareBrief({ verseRef: '시편 23:1' }, 200)).toBe('시편 23:1');
  });

  it('다 비면 빈 글자다 — 호출부가 "보낼 것이 없다"로 읽는다', () => {
    expect(qtShareBrief({}, 200)).toBe('');
  });
});
