import { formatPhone, normalizeOtp, normalizePhone, OTP_LENGTH } from './phone';

describe('normalizePhone', () => {
  it('모든 표기를 한 번호로 모은다 — 갈라지면 계정이 쪼개진다', () => {
    const same = [
      '010-6291-8111',
      '01062918111',
      '010 6291 8111',
      '+82 10 6291 8111',
      '+821062918111',
      '821062918111',
    ];
    for (const input of same) {
      expect(normalizePhone(input)).toBe('+821062918111');
    }
  });

  it('+82 뒤의 0도 떼어낸다 — 사람들이 가장 자주 쓰는 잘못된 모양이다', () => {
    expect(normalizePhone('+82 010-6291-8111')).toBe('+821062918111');
    expect(normalizePhone('+8201062918111')).toBe('+821062918111');
  });

  it('괄호·점·공백을 가리지 않는다', () => {
    expect(normalizePhone('(010) 6291.8111')).toBe('+821062918111');
    expect(normalizePhone('  010\t6291\n8111  ')).toBe('+821062918111');
  });

  it('옛 국번(011·016~019)의 7자리도 받는다', () => {
    expect(normalizePhone('011-234-5678')).toBe('+82112345678');
    expect(normalizePhone('019-1234-5678')).toBe('+821912345678');
  });

  it('자릿수가 어긋난 번호는 받지 않는다 — 다시 들어올 수 없는 계정이 생긴다', () => {
    expect(normalizePhone('010-629-8111')).toBeNull(); // 010은 8자리여야 한다
    expect(normalizePhone('010-6291-81110')).toBeNull();
    expect(normalizePhone('010')).toBeNull();
  });

  it('휴대전화가 아닌 번호는 받지 않는다', () => {
    expect(normalizePhone('02-1234-5678')).toBeNull(); // 서울 유선
    expect(normalizePhone('1588-1588')).toBeNull();
  });

  it('번호가 아닌 입력', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('   ')).toBeNull();
    expect(normalizePhone('없음')).toBeNull();
    expect(normalizePhone(undefined as unknown as string)).toBeNull();
  });

  it('한국 밖 번호는 국가번호를 추측하지 않고 그대로 둔다', () => {
    expect(normalizePhone('+1 415 555 0132')).toBe('+14155550132');
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
  });

  it('E.164 상한을 넘는 번호는 받지 않는다', () => {
    expect(normalizePhone(`+${'9'.repeat(16)}`)).toBeNull();
  });
});

describe('formatPhone', () => {
  it('한국 번호는 익숙한 모양으로 되돌린다', () => {
    expect(formatPhone('+821062918111')).toBe('010-6291-8111');
    expect(formatPhone('+82112345678')).toBe('011-234-5678');
  });

  it('왕복해도 같은 번호다', () => {
    expect(normalizePhone(formatPhone('+821062918111'))).toBe('+821062918111');
  });

  it('그 밖의 번호는 묶음을 추측하지 않는다 — 틀린 번호로 읽힌다', () => {
    expect(formatPhone('+14155550132')).toBe('+14155550132');
  });

  it('번호가 아니면 빈 문자열', () => {
    expect(formatPhone('')).toBe('');
    expect(formatPhone(undefined as unknown as string)).toBe('');
  });
});

describe('normalizeOtp', () => {
  it('숫자만 남기고 길이를 확인한다', () => {
    expect(normalizeOtp('123 456')).toBe('123456');
    expect(normalizeOtp('123-456')).toBe('123456');
  });

  it('길이가 다르면 받지 않는다', () => {
    expect(normalizeOtp('12345')).toBeNull();
    expect(normalizeOtp('1234567')).toBeNull();
    expect(normalizeOtp('')).toBeNull();
    expect(normalizeOtp(undefined as unknown as string)).toBeNull();
  });

  it('자릿수는 6이다', () => {
    expect(OTP_LENGTH).toBe(6);
  });
});
