import { deviceVerdict } from './deviceGuard';

describe('deviceVerdict — 이 기기가 이 계정을 계속 써도 되는가', () => {
  const mine = 'dev-aaa';

  it('등록된 기기가 없으면 내 기기로 등록한다', () => {
    expect(deviceVerdict({ mine, registered: null })).toBe('claim');
  });

  it('등록된 기기가 나면 그대로 쓴다', () => {
    expect(deviceVerdict({ mine, registered: 'dev-aaa' })).toBe('ok');
  });

  it('등록된 기기가 다르면 이 기기는 물러난다', () => {
    // 마지막에 로그인한 기기가 이긴다 — 폰을 바꾸거나 잃어버려도 저절로 풀린다
    expect(deviceVerdict({ mine, registered: 'dev-bbb' })).toBe('kicked');
  });

  it('내 기기를 식별하지 못하면 아무 판단도 하지 않는다', () => {
    // 빈 값으로 등록하면 모든 기기가 그 계정의 주인이 된다. 내쫓지도 않는다 —
    // 식별 실패는 사용자 잘못이 아니므로 쓰던 사람을 끊지 않는다
    expect(deviceVerdict({ mine: '', registered: null })).toBe('unknown');
    expect(deviceVerdict({ mine: '   ', registered: 'dev-bbb' })).toBe('unknown');
  });

  it('등록된 값이 비어 있으면 내 기기로 등록한다', () => {
    // 서버에 빈 문자열이 남아 있어도 "다른 기기"로 읽지 않는다
    expect(deviceVerdict({ mine, registered: '' })).toBe('claim');
  });
});
