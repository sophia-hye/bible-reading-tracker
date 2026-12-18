import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { onboardingRedirect, OPEN_DURING_ONBOARDING } from './routeGate';

describe('onboardingRedirect — 온보딩 전에 어디로 보낼 것인가', () => {
  const base = { ready: true, onboardingDone: false };

  it('아직 준비 전이면 아무 데도 보내지 않는다', () => {
    // 저장된 설정을 읽기 전에 보내면 온보딩을 끝낸 사람도 인트로로 끌려간다
    expect(
      onboardingRedirect({ ready: false, onboardingDone: false, segment: '(tabs)' }),
    ).toBeNull();
    expect(
      onboardingRedirect({ ready: false, onboardingDone: true, segment: 'onboarding' }),
    ).toBeNull();
  });

  it('온보딩 전에는 앱 안쪽 화면을 인트로로 되돌린다', () => {
    expect(onboardingRedirect({ ...base, segment: '(tabs)' })).toBe('/onboarding');
    expect(onboardingRedirect({ ...base, segment: undefined })).toBe('/onboarding');
    expect(onboardingRedirect({ ...base, segment: 'stats' })).toBe('/onboarding');
  });

  it('온보딩 화면 자신은 그대로 둔다', () => {
    expect(onboardingRedirect({ ...base, segment: 'onboarding' })).toBeNull();
  });

  it('계정 화면은 온보딩 중에도 열어 둔다', () => {
    // 인트로의 "무료로 시작"과 "로그인"이 스스로 보내는 곳이다.
    // 막아 두면 눌러도 인트로로 튕겨 돌아온다(2026-12-13에 실제로 그랬다)
    expect(onboardingRedirect({ ...base, segment: 'auth' })).toBeNull();
  });

  it('맞춤 목표를 누를 때 뜨는 프리미엄 안내도 열어 둔다', () => {
    // 목표 단계의 "직접 고르기 (프리미엄)"가 보내는 곳이다.
    // 막혀 있으면 온보딩이 처음 단계로 되감겨 고르던 설정을 잃는다
    expect(onboardingRedirect({ ...base, segment: 'premium' })).toBeNull();
  });

  it('온보딩이 보내는 모든 화면이 열린 목록에 있다', () => {
    // 한 곳만 빠뜨리면 그 버튼이 인트로로 튕긴다 — 두 번 당했으므로 여기서 잡는다.
    // 온보딩에 새 버튼이 생기면 이 테스트가 먼저 깨진다.
    const source = readFileSync(join(__dirname, '..', '..', 'app', 'onboarding.tsx'), 'utf-8');
    const pushed = [
      ...source.matchAll(/router\.push\(\s*(?:\{[^}]*pathname:\s*)?'\/([a-z-]+)'/g),
    ].map((m) => m[1]);

    expect(pushed.length).toBeGreaterThan(0);
    for (const segment of pushed) {
      expect(OPEN_DURING_ONBOARDING).toContain(segment);
    }
  });

  it('온보딩을 끝냈으면 인트로에 머물지 않게 한다', () => {
    expect(onboardingRedirect({ ready: true, onboardingDone: true, segment: 'onboarding' })).toBe(
      '/',
    );
  });

  it('온보딩을 끝낸 뒤에는 어느 화면도 막지 않는다', () => {
    expect(onboardingRedirect({ ready: true, onboardingDone: true, segment: 'auth' })).toBeNull();
    expect(onboardingRedirect({ ready: true, onboardingDone: true, segment: '(tabs)' })).toBeNull();
  });
});
