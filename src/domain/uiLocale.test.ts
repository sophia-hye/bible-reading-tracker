import { isUiLocale, localeFromTag, UI_LOCALES, UI_LOCALE_NAMES } from './uiLocale';

describe('localeFromTag — 기기의 말에서 앱의 말로', () => {
  it('한국어 기기는 한국어', () => {
    expect(localeFromTag('ko')).toBe('ko');
    expect(localeFromTag('ko-KR')).toBe('ko');
    expect(localeFromTag('ko_KR')).toBe('ko');
    expect(localeFromTag('KO-kr')).toBe('ko');
  });

  it('영어 기기는 영어', () => {
    expect(localeFromTag('en')).toBe('en');
    expect(localeFromTag('en-US')).toBe('en');
  });

  it('셋째 말은 영어로 연다 — 프랑스어 기기에 한국어를 들이밀지 않는다', () => {
    expect(localeFromTag('fr-FR')).toBe('en');
    expect(localeFromTag('ja-JP')).toBe('en');
    expect(localeFromTag('zh-Hans-CN')).toBe('en');
  });

  it('콘칸어(kok)를 한국어로 보지 않는다', () => {
    expect(localeFromTag('kok-IN')).toBe('en');
  });

  it('읽을 수 없는 값이면 한국어로 연다', () => {
    expect(localeFromTag(null)).toBe('ko');
    expect(localeFromTag(undefined)).toBe('ko');
    expect(localeFromTag('')).toBe('ko');
    expect(localeFromTag('   ')).toBe('ko');
  });
});

describe('말의 목록', () => {
  it('두 말뿐이고, 저마다 제 말로 적혀 있다', () => {
    expect(UI_LOCALES).toEqual(['ko', 'en']);
    expect(UI_LOCALE_NAMES.ko).toBe('한국어');
    expect(UI_LOCALE_NAMES.en).toBe('English');
  });

  it('아는 말만 말로 본다', () => {
    expect(isUiLocale('ko')).toBe(true);
    expect(isUiLocale('en')).toBe(true);
    expect(isUiLocale('jp')).toBe(false);
    expect(isUiLocale(null)).toBe(false);
  });
});
