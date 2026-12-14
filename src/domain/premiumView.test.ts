import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREMIUM_FEATURES } from './entitlement';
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


// 프리미엄 기능을 늘릴 때마다 안내 화면에 한 줄 적는 것을 잊는다. 잊으면 돈을 내는 사람이
// 무엇을 사는지 모른 채 사게 되므로, 목록이 빠지면 테스트가 먼저 깨지게 둔다.
describe('프리미엄 안내 화면이 모든 기능을 말하는가', () => {
  const source = readFileSync(join(__dirname, '..', '..', 'app', 'premium.tsx'), 'utf8');

  it.each([...PREMIUM_FEATURES])('%s 를 목록에 적어 둔다', (feature) => {
    const key = `premium.feat${feature[0]!.toUpperCase()}${feature.slice(1)}`;
    expect(source).toContain(`'${key}'`);
  });
});
