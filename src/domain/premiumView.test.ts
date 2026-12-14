import { purchaseSection } from './premiumView';

describe('purchaseSection — 구매 구역에 무엇을 보일 것인가', () => {
  it('이미 프리미엄이면 보유 상태를 보인다', () => {
    expect(purchaseSection({ premium: true, productCount: 3 })).toBe('active');
  });

  it('보유 상태는 상품을 못 받아와도 흔들리지 않는다', () => {
    // 스토어가 잠시 막혀도 이미 산 사람에게 "구매할 수 없다"고 말하면 안 된다
    expect(purchaseSection({ premium: true, productCount: 0 })).toBe('active');
  });

  it('상품을 하나라도 받아왔으면 요금제를 보인다', () => {
    expect(purchaseSection({ premium: false, productCount: 1 })).toBe('plans');
    expect(purchaseSection({ premium: false, productCount: 3 })).toBe('plans');
  });

  it('상품이 하나도 없으면 살 수 없다고 분명히 말한다', () => {
    // 여기서 아무 말도 하지 않으면 화면에 '구매 복원'만 남아, 산 적 없는 사람이
    // 그것을 구매 버튼으로 읽는다(2026-12-13 보고)
    expect(purchaseSection({ premium: false, productCount: 0 })).toBe('unavailable');
  });
});
