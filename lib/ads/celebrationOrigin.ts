// 축하 모달을 닫으면 **어느 화면으로 돌아가는가** — 전면광고 금지 위치 판정에 쓴다 (FR-47).
//
// 배지 축하 모달은 어느 화면에서든 자동으로 떠서 닫으면 그 화면으로 돌아간다. 본문 리더에서
// 장을 체크해 배지가 떴다면, 닫은 뒤의 전면광고는 리더 위를 덮는다 — "읽는 흐름을 광고로
// 끊지 않는다"가 깨지는 자리다. AdPlacement 타입에 금지 위치를 올려 둔 것이 실제로 일하도록,
// 모달을 띄우는 쪽(app/_layout.tsx)이 돌아갈 화면을 여기 적어 둔다.

import type { AdPlacement } from '../../src/domain/adPolicy';

/** expo-router의 첫 세그먼트 → 광고 위치. 적히지 않은 화면은 축하 자리로 본다 */
const BY_SEGMENT: Record<string, AdPlacement> = {
  reader: 'reader',
  book: 'reader',
  qt: 'qt',
};

let origin: AdPlacement = 'celebration';

/** 축하 모달을 띄우기 직전의 화면을 적어 둔다 */
export function rememberCelebrationOrigin(segment: string | undefined): void {
  origin = (segment !== undefined ? BY_SEGMENT[segment] : undefined) ?? 'celebration';
}

/** 축하 모달을 닫고 돌아갈 화면 */
export function celebrationOrigin(): AdPlacement {
  return origin;
}
