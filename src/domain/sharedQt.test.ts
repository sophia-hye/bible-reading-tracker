import { sharedQtSections, type SharedQt } from './sharedQt';

const base: SharedQt = {
  id: 'p1',
  authorId: 'u1',
  authorNickname: '지혜',
  qtOn: '2026-12-17',
  verseRef: '시편 23:1',
  title: '나의 목자',
  summary: '다윗의 고백',
  question: '나는 무엇을 부족하다 여기나',
  body: '부족함이 없다',
  application: '불평을 세지 않기',
  prayer: '이끌어 주세요',
  createdAt: '2026-12-17T01:00:00.000Z',
};

describe('sharedQtSections', () => {
  it('적힌 칸을 양식 차례로 준다 — 요약·질문하기·묵상·적용하기·기도하기', () => {
    expect(sharedQtSections(base)).toEqual([
      { labelKey: 'qt.summaryLabel', text: '다윗의 고백' },
      { labelKey: 'qt.questionLabel', text: '나는 무엇을 부족하다 여기나' },
      { labelKey: 'qt.bodyLabel', text: '부족함이 없다' },
      { labelKey: 'qt.applicationLabel', text: '불평을 세지 않기' },
      { labelKey: 'qt.prayerLabel', text: '이끌어 주세요' },
    ]);
  });

  it('빈 칸은 빼고 준다 — 쓰지 않은 칸의 이름표만 남으면 안 된다', () => {
    const got = sharedQtSections({ ...base, summary: '', question: '', application: '   ' });
    expect(got.map((s) => s.labelKey)).toEqual(['qt.bodyLabel', 'qt.prayerLabel']);
  });

  it('구절과 제목은 넣지 않는다 — 그 둘은 머리글로 따로 보여 준다', () => {
    const got = sharedQtSections({
      ...base,
      summary: '',
      question: '',
      body: '',
      application: '',
      prayer: '',
    });
    expect(got).toEqual([]);
  });

  it('칸 안의 줄바꿈은 지킨다 - 여러 문단으로 적는 글이다', () => {
    const got = sharedQtSections({ ...base, body: '한 줄\n\n두 줄' });
    expect(got[2]).toEqual({ labelKey: 'qt.bodyLabel', text: '한 줄\n\n두 줄' });
  });

  it('글쓴이가 그룹을 나가도 칸은 그대로다 - 글은 남는다', () => {
    expect(sharedQtSections({ ...base, authorNickname: null })).toHaveLength(5);
  });
});
