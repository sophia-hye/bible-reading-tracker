import {
  INVITE_ALPHABET,
  INVITE_LENGTH,
  formatInviteCode,
  inviteCodeFromUrl,
  inviteUrl,
  isInviteCode,
  normalizeInviteCode,
} from './inviteCode';

describe('초대 코드', () => {
  it('헷갈리는 글자는 글자판에 없다', () => {
    for (const ch of ['0', '1', 'I', 'L', 'O']) {
      expect(INVITE_ALPHABET).not.toContain(ch);
    }
    expect(INVITE_LENGTH).toBe(6);
  });

  it('손으로 옮겨 적은 모양을 받아 준다', () => {
    expect(normalizeInviteCode('abc-d23')).toBe('ABCD23');
    expect(normalizeInviteCode(' ABC D23 ')).toBe('ABCD23');
    expect(normalizeInviteCode('abc_d23')).toBe('ABCD23');
  });

  it('글자판에 없는 글자가 섞이면 코드가 아니다', () => {
    expect(isInviteCode('ABCD23')).toBe(true);
    expect(isInviteCode('abc-d23')).toBe(true);
    expect(isInviteCode('ABCD2O')).toBe(false);
    expect(isInviteCode('ABCD2')).toBe(false);
    expect(isInviteCode('ABCD234')).toBe(false);
    expect(isInviteCode('')).toBe(false);
  });

  it('보여 줄 때는 셋씩 끊는다', () => {
    expect(formatInviteCode('ABCD23')).toBe('ABC-D23');
    expect(formatInviteCode('abcd23')).toBe('ABC-D23');
    expect(formatInviteCode('짧음')).toBe('짧음');
  });

  it('초대 주소를 만들고 다시 읽는다', () => {
    const url = inviteUrl('ABCD23');
    expect(url).toBe('bibletracker://join/ABCD23');
    expect(inviteCodeFromUrl(url)).toBe('ABCD23');
  });

  it('주소에서 코드만 꺼낸다 — 뒤에 붙은 물음표와 슬래시를 넘긴다', () => {
    expect(inviteCodeFromUrl('bibletracker://join/abc-d23/?from=kakao')).toBe('ABCD23');
    expect(inviteCodeFromUrl('https://example.com/join/ABCD23')).toBe('ABCD23');
    expect(inviteCodeFromUrl('bibletracker://join/')).toBeNull();
    expect(inviteCodeFromUrl('bibletracker://premium')).toBeNull();
  });
});
