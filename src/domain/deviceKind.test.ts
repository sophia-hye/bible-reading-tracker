import { deviceSlot, TABLET_MIN_DP } from './deviceKind';

describe('deviceSlot — 이 기기를 어느 자리로 셀 것인가', () => {
  it('아이패드는 태블릿', () => {
    expect(deviceSlot({ os: 'ios', isPad: true, shortestSide: 834 })).toBe('tablet');
  });

  it('아이폰은 휴대폰 — 화면이 커도 마찬가지다', () => {
    // Pro Max는 가로 430dp라 안드로이드 기준으로는 애매하지만, iOS는 기기가 스스로 말해 준다
    expect(deviceSlot({ os: 'ios', isPad: false, shortestSide: 430 })).toBe('phone');
  });

  it('안드로이드는 짧은 변으로 가른다 — 플랫폼 자신의 태블릿 기준(600dp)', () => {
    expect(deviceSlot({ os: 'android', isPad: false, shortestSide: 600 })).toBe('tablet');
    expect(deviceSlot({ os: 'android', isPad: false, shortestSide: 800 })).toBe('tablet');
    expect(deviceSlot({ os: 'android', isPad: false, shortestSide: 599 })).toBe('phone');
    expect(deviceSlot({ os: 'android', isPad: false, shortestSide: 411 })).toBe('phone');
  });

  it('기준값은 안드로이드의 태블릿 레이아웃 기준과 같다', () => {
    expect(TABLET_MIN_DP).toBe(600);
  });

  it('알 수 없는 플랫폼은 휴대폰으로 센다', () => {
    // 느슨하게 세면 자리가 하나 더 생긴다. 모를 때는 엄한 쪽으로 — 사용자는 휴대폰이 기본이다
    expect(deviceSlot({ os: 'web', isPad: false, shortestSide: 1200 })).toBe('phone');
    expect(deviceSlot({ os: 'windows', isPad: false, shortestSide: 1440 })).toBe('phone');
  });

  it('화면 크기를 못 읽어도 휴대폰으로 센다', () => {
    expect(deviceSlot({ os: 'android', isPad: false, shortestSide: 0 })).toBe('phone');
  });
});
