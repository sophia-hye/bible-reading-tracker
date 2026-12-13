import { emailBlockReason, phoneBlockReason } from './authInput';

describe('phoneBlockReason — 인증번호 버튼이 왜 안 눌리는가', () => {
  it('아직 아무것도 안 적었으면 꾸짖지 않는다', () => {
    expect(phoneBlockReason('')).toBe('empty');
    expect(phoneBlockReason('   ')).toBe('empty');
  });

  it('적었는데 번호 모양이 아니면 그 사실을 알려 준다', () => {
    // 버튼만 죽어 있으면 사용자는 앱이 고장 난 줄 안다
    expect(phoneBlockReason('010')).toBe('format');
    expect(phoneBlockReason('0106291')).toBe('format');
    expect(phoneBlockReason('02-123-4567')).toBe('format');
  });

  it('제대로 된 휴대전화 번호면 막지 않는다', () => {
    expect(phoneBlockReason('010-1234-5678')).toBeNull();
    expect(phoneBlockReason('01012345678')).toBeNull();
    expect(phoneBlockReason('+82 10 1234 5678')).toBeNull();
  });
});

describe('emailBlockReason — 이메일 버튼이 왜 안 눌리는가', () => {
  it('둘 다 비었으면 꾸짖지 않는다', () => {
    expect(emailBlockReason('', '')).toBe('empty');
  });

  it('이메일이 비었으면 이메일을 먼저 말한다', () => {
    expect(emailBlockReason('  ', 'longenough')).toBe('email');
  });

  it('비밀번호가 짧으면 몇 자가 필요한지 알려 준다', () => {
    expect(emailBlockReason('a@b.com', '')).toBe('password');
    expect(emailBlockReason('a@b.com', '12345')).toBe('password');
  });

  it('둘 다 갖춰지면 막지 않는다', () => {
    expect(emailBlockReason('a@b.com', '123456')).toBeNull();
    expect(emailBlockReason('  a@b.com  ', 'secret1')).toBeNull();
  });
});
