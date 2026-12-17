// 온보딩 가드의 판단 — 순수 함수 (Domain).
//
// 온보딩을 끝내지 않은 사람이 앱 안쪽을 돌아다니면 역본도 목표도 없는 빈 화면을 본다.
// 그래서 인트로로 되돌린다. 다만 인트로가 스스로 보내는 화면까지 되돌리면 안 된다 —
// "무료로 시작"과 "로그인"은 계정 화면으로 보내는데, 그 화면을 막아 두면 누르는 순간
// 인트로로 튕겨 돌아온다(2026-12-13에 실제로 그랬다. 사용자에게는 버튼이 고장 난 것으로 보인다).

/** 보낼 곳. 보내지 않을 때는 null */
export type RedirectTarget = '/onboarding' | '/' | null;

export interface GateInput {
  /** 저장된 설정을 읽었는가. 읽기 전에 판단하면 끝낸 사람도 인트로로 끌려간다 */
  ready: boolean;
  onboardingDone: boolean;
  /** 지금 화면의 첫 경로 조각(expo-router segments[0]). 루트면 undefined */
  segment: string | undefined;
}

/**
 * 온보딩 중에도 열어 두는 화면 — 온보딩이 스스로 보내는 곳.
 *
 * `app/onboarding.tsx`의 `router.push` 대상이 모두 여기 있어야 한다. 테스트가 그 파일을
 * 읽어 대조하므로, 새 버튼이 생기면 목록을 고치기 전에는 테스트가 깨진다.
 * - auth: 인트로의 "무료로 시작", "로그인"
 * - premium: 목표 단계의 "직접 고르기 (프리미엄)" — 맞춤 계획은 유료다(FR-24·49)
 */
export const OPEN_DURING_ONBOARDING: readonly string[] = ['onboarding', 'auth', 'premium'];

export function onboardingRedirect({ ready, onboardingDone, segment }: GateInput): RedirectTarget {
  if (!ready) return null;

  if (!onboardingDone) {
    return segment !== undefined && OPEN_DURING_ONBOARDING.includes(segment) ? null : '/onboarding';
  }

  return segment === 'onboarding' ? '/' : null;
}
