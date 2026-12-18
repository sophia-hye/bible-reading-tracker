import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  isReportable,
  normalizeReport,
  reportLabelKey,
  type ReportDraft,
} from './report';

const draft = (over: Partial<ReportDraft> = {}): ReportDraft => ({
  target: 'post',
  targetId: 'p1',
  authorId: 'u2',
  reason: 'harassment',
  note: '',
  ...over,
});

describe('REPORT_REASONS', () => {
  it('사유마다 말 열쇠가 있다 — 화면에 코드가 새어 나오면 안 된다', () => {
    for (const r of REPORT_REASONS) {
      expect(reportLabelKey(r)).toBe(`report.reason.${r}`);
    }
  });

  it('기타가 마지막이다 — 고르기 쉬운 것을 앞에 둔다', () => {
    expect(REPORT_REASONS[REPORT_REASONS.length - 1]).toBe('other');
  });
});

describe('isReportable', () => {
  it('남이 쓴 글은 신고할 수 있다', () => {
    expect(isReportable('u2', 'u1')).toBe(true);
  });

  it('내 글은 신고할 수 없다 — 지우면 될 일이다', () => {
    expect(isReportable('u1', 'u1')).toBe(false);
  });

  it('글쓴이를 모르면 신고할 수 없다 — 누구를 신고하는지 알 수 없다', () => {
    expect(isReportable(null, 'u1')).toBe(false);
  });

  it('로그인하지 않았으면 신고할 수 없다', () => {
    expect(isReportable('u2', 'local')).toBe(false);
    expect(isReportable('u2', null)).toBe(false);
  });
});

describe('normalizeReport', () => {
  it('적은 그대로 넘긴다', () => {
    expect(normalizeReport(draft({ note: '  심한 말이 적혀 있어요  ' }))).toEqual({
      target: 'post',
      targetId: 'p1',
      authorId: 'u2',
      reason: 'harassment',
      note: '심한 말이 적혀 있어요',
    });
  });

  it('너무 긴 설명은 자른다 — 서버도 같은 길이로 막는다', () => {
    const got = normalizeReport(draft({ note: 'ㄱ'.repeat(REPORT_NOTE_MAX + 50) }));
    expect(got.note).toHaveLength(REPORT_NOTE_MAX);
  });

  it('모르는 사유는 기타로 받는다 — 옛 앱이 보낸 값도 버리지 않는다', () => {
    expect(normalizeReport(draft({ reason: 'nonsense' as never })).reason).toBe('other');
  });

  it('들어온 것을 건드리지 않는다', () => {
    const input = draft({ note: '  공백  ' });
    normalizeReport(input);
    expect(input.note).toBe('  공백  ');
  });
});
