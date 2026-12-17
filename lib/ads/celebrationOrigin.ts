// 축하 모달을 닫으면 **어느 화면으로 돌아가는가** — 전면광고 금지 위치 판정에 쓴다 (FR-47).
//
// 배지 축하 모달은 어느 화면에서든 자동으로 떠서 닫으면 그 화면으로 돌아간다. 본문 리더에서
// 장을 체크해 배지가 떴다면, 닫은 뒤의 전면광고는 리더 위를 덮는다 — "읽는 흐름을 광고로
// 끊지 않는다"가 깨지는 자리다. AdPlacement 타입에 금지 위치를 올려 둔 것이 실제로 일하도록,
// 모달을 띄우는 쪽(app/_layout.tsx)이 돌아갈 화면을 여기 적어 둔다.

import type { AdPlacement } from '../../src/domain/adPolicy';

/** expo-router 세그먼트 → 광고 위치. 적히지 않은 화면은 축하 자리로 본다 */
const BY_SEGMENT: Record<string, AdPlacement> = {
  reader: 'reader',
  book: 'reader',
  qt: 'qt',
};

let origin: AdPlacement = 'celebration';

/**
 * 축하 모달을 띄우기 직전의 화면을 적어 둔다.
 *
 * 첫 세그먼트만 보면 안 된다 — 탭 안의 화면은 첫 조각이 '(tabs)'라 어느 탭인지 알 수 없다.
 * QT가 탭으로 올라오면서(계획 2.56) 그게 실제 문제가 됐다: 첫 조각만 보던 때는 QT 목록에서
 * 배지가 떠도 '(tabs)'로 읽혀 축하 자리가 되고, 닫는 순간 전면광고가 QT 위를 덮는다.
 * 그래서 괄호로 묶인 조각(expo-router의 그룹)은 건너뛰고 그 안의 화면 이름을 본다.
 */
export function rememberCelebrationOrigin(
  segments: readonly (string | undefined)[] | string | undefined,
): void {
  const list = typeof segments === 'string' || segments === undefined ? [segments] : segments;
  const screen = list.find(
    (seg): seg is string =>
      typeof seg === 'string' && seg.length > 0 && !(seg.startsWith('(') && seg.endsWith(')')),
  );
  origin = (screen !== undefined ? BY_SEGMENT[screen] : undefined) ?? 'celebration';
}

/** 축하 모달을 닫고 돌아갈 화면 */
export function celebrationOrigin(): AdPlacement {
  return origin;
}
