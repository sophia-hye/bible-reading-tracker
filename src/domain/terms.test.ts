import { canPost, needsTerms, TERMS_UNKNOWN, TERMS_VERSION } from './terms';

const accepted = (version: string) => ({ version, acceptedAt: '2026-12-18T00:00:00Z' });

describe('needsTerms', () => {
  it('동의한 적이 없으면 받아야 한다', () => {
    expect(needsTerms(TERMS_UNKNOWN)).toBe(true);
  });

  it('지금 판에 동의했으면 받지 않는다', () => {
    expect(needsTerms(accepted(TERMS_VERSION))).toBe(false);
  });

  it('지난 판에 동의했으면 다시 받는다', () => {
    expect(needsTerms(accepted('2026-01-01'))).toBe(true);
  });

  it('아직 물어보지 않았으면(null) 띄우지 않는다 - 이미 동의한 사람에게 켤 때마다 보이면 안 된다', () => {
    expect(needsTerms(null)).toBe(false);
  });
});

describe('canPost', () => {
  it('지금 판에 동의해야 올릴 수 있다', () => {
    expect(canPost(accepted(TERMS_VERSION))).toBe(true);
  });

  it('동의한 적이 없으면 올릴 수 없다', () => {
    expect(canPost(TERMS_UNKNOWN)).toBe(false);
  });

  it('지난 판만 동의했으면 올릴 수 없다', () => {
    expect(canPost(accepted('2026-01-01'))).toBe(false);
  });

  it('모르는 동안에는 올릴 수 없다 - 서버가 막을 것이므로 미리 막는 편이 낫다', () => {
    expect(canPost(null)).toBe(false);
  });
});

describe('TERMS_VERSION', () => {
  it('약관 문서의 시행일과 같은 모양이다', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
