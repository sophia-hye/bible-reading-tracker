// 기기를 어느 자리로 셀 것인가 — 순수 함수 (Domain).
//
// 한 계정에 **휴대폰 1대 + 태블릿 1대**를 허용한다(FR-56). 한 사람이 폰과 패드를 함께
// 쓰는 것은 정상이고, 휴대폰 두 대는 계정 돌려쓰기에 가깝다는 판단이다.
//
// 기기 식별자(lib/device.ts)는 아무 뜻 없는 임의 값이라 그것만으로는 종류를 알 수 없다.
// 그래서 종류를 따로 판정해 함께 보낸다. 네이티브 모듈은 쓰지 않는다 — iOS는 기기가
// 스스로 패드인지 말해 주고(Platform.isPad), 안드로이드는 플랫폼 자신의 태블릿 기준인
// 짧은 변 600dp를 쓴다(sw600dp 리소스 한정자와 같은 값).

export type DeviceSlot = 'phone' | 'tablet';

/** 안드로이드가 태블릿 레이아웃을 쓰기 시작하는 짧은 변 길이(dp) */
export const TABLET_MIN_DP = 600;

export interface DeviceSlotInput {
  /** Platform.OS */
  os: string;
  /** iOS에서만 뜻이 있다 (Platform.isPad) */
  isPad: boolean;
  /** 화면의 짧은 변 (dp). 읽지 못했으면 0 */
  shortestSide: number;
}

export function deviceSlot({ os, isPad, shortestSide }: DeviceSlotInput): DeviceSlot {
  if (os === 'ios') return isPad ? 'tablet' : 'phone';
  if (os === 'android') return shortestSide >= TABLET_MIN_DP ? 'tablet' : 'phone';
  // 모르는 플랫폼을 태블릿으로 세면 자리가 하나 더 생긴다. 엄한 쪽으로 둔다
  return 'phone';
}
