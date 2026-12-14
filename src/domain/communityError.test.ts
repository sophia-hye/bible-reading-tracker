import { communityErrorKey } from './communityError';

describe('서버가 던진 말을 사람의 말로', () => {
  it('없는 코드', () => {
    expect(communityErrorKey('invite code not found')).toBe('comm.errCode');
    // supabase-js는 함수 이름과 오류를 한 줄에 붙여 돌려준다
    expect(communityErrorKey('joinGroup failed: invite code not found')).toBe('comm.errCode');
  });

  it('꽉 찬 그룹과 너무 많은 그룹을 가린다', () => {
    expect(communityErrorKey('group is full')).toBe('comm.errFull');
    expect(communityErrorKey('too many groups')).toBe('comm.errTooMany');
    expect(communityErrorKey('too many challenges')).toBe('comm.errTooManyChallenges');
  });

  it('멤버가 아닌 자리와 로그아웃된 자리는 다른 말이다', () => {
    expect(communityErrorKey('not a member')).toBe('comm.errNotMember');
    expect(communityErrorKey('not authenticated')).toBe('comm.errSignedOut');
  });

  it('이름·목표가 비면 그 자리를 짚어 준다', () => {
    expect(communityErrorKey('nickname required')).toBe('comm.errNickname');
    expect(communityErrorKey('group name required')).toBe('comm.errName');
  });

  it('모르는 오류는 모른다고 한다 — 서버의 영어를 그대로 들이밀지 않는다', () => {
    expect(communityErrorKey('relation "brt_group" does not exist')).toBe('comm.errUnknown');
    expect(communityErrorKey('')).toBe('comm.errUnknown');
  });
});
