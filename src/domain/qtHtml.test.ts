import { qtExportHtml, type QtHtmlLabels } from './qtHtml';

const labels: QtHtmlLabels = {
  appName: '한장한절',
  tagline: '한 절씩, 끝까지',
  docTitle: '2026년 QT 2편',
  verse: '말씀 구절',
  title: '제목',
  summary: '요약',
  question: '질문하기',
  body: '묵상',
  application: '적용하기',
  prayer: '기도하기',
  untitled: '제목 없음',
};

const entry = (qtOn: string, over: Record<string, string> = {}) => ({
  qtOn,
  dayLabel: qtOn,
  monthLabel: qtOn.slice(0, 7),
  verseRef: '',
  title: '',
  summary: '',
  question: '',
  body: '',
  application: '',
  prayer: '',
  ...over,
});

describe('qtExportHtml', () => {
  it('글 한 편의 적힌 칸만 담는다', () => {
    const html = qtExportHtml([entry('2026-12-18', { body: '부족함이 없다' })], labels);
    expect(html).toContain('부족함이 없다');
    expect(html).toContain('묵상');
    // 쓰지 않은 칸의 이름표가 빈 채로 남으면 안 된다
    expect(html).not.toContain('기도하기');
  });

  it('달 머리글을 한 번씩만 찍는다', () => {
    const html = qtExportHtml(
      [
        entry('2026-12-18', { monthLabel: '2026년 12월', body: 'ㄱ' }),
        entry('2026-12-01', { monthLabel: '2026년 12월', body: 'ㄴ' }),
        entry('2026-11-30', { monthLabel: '2026년 11월', body: 'ㄷ' }),
      ],
      labels,
    );
    expect(html.match(/2026년 12월/g)).toHaveLength(1);
    expect(html.match(/2026년 11월/g)).toHaveLength(1);
  });

  it('제목이 없으면 대신할 말을 쓴다 — 빈 줄이 남으면 안 된다', () => {
    const html = qtExportHtml([entry('2026-12-18', { body: '글' })], labels);
    expect(html).toContain('제목 없음');
  });

  it('HTML을 깨뜨리는 글자를 막는다 — 사람이 쓴 글이 태그가 되면 안 된다', () => {
    const html = qtExportHtml(
      [entry('2026-12-18', { body: '<script>alert(1)</script> & "따옴표"' })],
      labels,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp;');
  });

  it('줄바꿈을 <br>로 옮긴다 — 문단이 한 줄로 뭉치면 안 된다', () => {
    const html = qtExportHtml([entry('2026-12-18', { body: '한 줄\n두 줄' })], labels);
    expect(html).toContain('한 줄<br>두 줄');
  });

  it('표지에 앱 이름과 제목이 들어간다', () => {
    const html = qtExportHtml([entry('2026-12-18', { body: '글' })], labels);
    expect(html).toContain('한장한절');
    expect(html).toContain('2026년 QT 2편');
  });

  it('빈 목록도 깨지지 않는다 — 온전한 문서를 준다', () => {
    const html = qtExportHtml([], labels);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('</html>');
  });

  it('한 편짜리는 표지를 따로 두지 않는다 — 카드 한 장이다', () => {
    const one = qtExportHtml([entry('2026-12-18', { body: '글' })], labels, { card: true });
    expect(one).not.toContain('2026년 QT 2편');
    expect(one).toContain('한 절씩, 끝까지');
  });
});
