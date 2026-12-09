import { attributionFor, loadChapterText, toTranslation, TRANSLATIONS } from './bibleText';

describe('toTranslation', () => {
  it('번들 역본은 그대로 통과시킨다', () => {
    expect(toTranslation('KRV')).toBe('KRV');
    expect(toTranslation('WEB')).toBe('WEB');
  });

  it('더 이상 쓰지 않는 KJV 설정은 WEB으로 옮긴다', () => {
    expect(toTranslation('KJV')).toBe('WEB');
  });

  it('알 수 없는 값은 개역한글로 되돌린다', () => {
    expect(toTranslation('')).toBe('KRV');
    expect(toTranslation('NIV')).toBe('KRV');
  });
});

describe('loadChapterText', () => {
  it('번들에서 바로 본문을 돌려준다', () => {
    const verses = loadChapterText('KRV', 1, 1);
    expect(verses).toHaveLength(31);
    expect(verses[0]?.text).toBe('태초에 하나님이 천지를 창조하시니라');
  });

  it('없는 장은 예외다', () => {
    expect(() => loadChapterText('KRV', 1, 999)).toThrow();
  });
});

describe('attributionFor', () => {
  it('역본별 출처 문구를 돌려준다', () => {
    expect(attributionFor('KRV')).toContain('대한성서공회');
    expect(attributionFor('WEB')).toContain('World English Bible');
  });
});

describe('TRANSLATIONS', () => {
  it('화면 선택지는 개역한글과 WEB 두 개다', () => {
    expect(TRANSLATIONS.map((t) => t.id)).toEqual(['KRV', 'WEB']);
  });
});
