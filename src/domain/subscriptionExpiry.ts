// 구독 만료 시각을 정하는 규칙 — 순수 함수 (Domain). FR-49.
//
// 스토어마다 알려주는 것이 다르다:
//   - iOS(StoreKit 2)는 만료 시각을 준다.
//   - 구글 플레이 클라이언트 API에는 만료 시각이 **없고** isActive만 있다.
// 그래서 만료일을 받지 못하면 "확인한 시점부터 얼마간 유효"로 적어 두고, 앱이 네트워크에
// 닿을 때마다 다시 늘린다. 어댑터가 아니라 여기 두는 이유는 이 판단이 결제한 사용자의
// 권한을 좌우하는데 네이티브 모듈 안에서는 테스트할 수 없기 때문이다.

/**
 * 만료일을 모를 때 믿어 주는 기간.
 *
 * 30일로 둔 이유: 월 구독 한 주기만큼이다. 선교지·비행기 모드로 몇 주 떨어져 있는
 * 사용자가 결제 중인데 광고가 돌아오는 쪽이, 해지한 사람이 한 달 더 쓰는 쪽보다 나쁘다
 * (프리미엄은 원가가 0이고, 해지는 네트워크에 닿는 순간 반영된다).
 */
export const ACTIVE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * 스토어가 준 만료 시각(ms)을 ISO로. 값이 없거나 쓸 수 없으면 유예 기간을 적어 둔다.
 *
 * `nowMs`가 쓸 수 없는 값이면 만료를 적을 근거가 없다 — null을 돌려주고, 호출부는
 * 그 구독을 보유 목록에 넣지 않는다(만료를 못 적은 구독은 영구 구독이 되어 버린다).
 */
export function expiryOf(expirationMs: number | null | undefined, nowMs: number): string | null {
  if (typeof expirationMs === 'number' && Number.isFinite(expirationMs) && expirationMs > 0) {
    return new Date(expirationMs).toISOString();
  }
  if (!Number.isFinite(nowMs)) return null;
  return new Date(nowMs + ACTIVE_GRACE_MS).toISOString();
}
