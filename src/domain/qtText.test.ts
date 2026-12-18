import { qtTextSections } from './qtText';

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
