import { deletionAvailability } from './account';

describe('deletionAvailability — 탈퇴 버튼을 보여 줄 수 있는가', () => {
  it('로그인한 사용자이고 서버가 연결돼 있으면 쓸 수 있다', () => {
    expect(deletionAvailability({ signedIn: true, remoteConfigured: true })).toBe('ok');
  });

  it('게스트에게는 지울 계정이 없다', () => {
    expect(deletionAvailability({ signedIn: false, remoteConfigured: true })).toBe('guest');
  });

  it('서버가 연결되지 않은 빌드에서는 지울 수 없다 — 지운 척하면 계정이 서버에 남는다', () => {
    expect(deletionAvailability({ signedIn: true, remoteConfigured: false })).toBe('unavailable');
  });

  it('게스트이면서 서버도 없으면 게스트가 먼저다 — 보여 줄 말이 "계정이 없다"여야 한다', () => {
    expect(deletionAvailability({ signedIn: false, remoteConfigured: false })).toBe('guest');
  });
});
