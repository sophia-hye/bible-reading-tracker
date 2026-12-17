// 이 기기의 식별자 (Infrastructure).
//
// 한 계정 한 기기(FR-56)를 판정하려면 "이 기기"를 가리킬 이름이 필요하다. 하드웨어
// 고유값은 쓰지 않는다 — iOS는 그런 값을 주지 않고(벤더 ID도 재설치로 바뀐다), 기기
// 고유값 수집은 개인정보 항목만 늘린다. 대신 **처음 물을 때 만들어 저장하는 임의의 값**을
// 쓴다. 서버에는 이 값만 올라가므로 그 자체로는 아무것도 가리키지 않는다.
//
// 앱을 지웠다 깔면 새 값이 된다. 같은 사람이 제 기기를 다시 등록하는 것뿐이고, 마지막
// 기기가 이기는 규칙이라 해가 없다(src/domain/deviceGuard.ts).

import { Dimensions, Platform } from 'react-native';
import { deviceSlot, type DeviceSlot } from '../src/domain/deviceKind';
import { asyncKeyValue } from './asyncKeyValue';

const KEY = 'brt.deviceId.v1';

/**
 * 이 기기를 어느 자리로 셀 것인가 — 휴대폰 1대 + 태블릿 1대 (FR-56).
 *
 * 판정 규칙은 순수 함수에 있고(src/domain/deviceKind.ts) 여기서는 플랫폼 값만 모은다.
 * `Platform.isPad`는 iOS에만 있으므로 그 플랫폼에서만 읽는다.
 */
export function deviceKind(): DeviceSlot {
  const { width, height } = Dimensions.get('window');
  return deviceSlot({
    os: Platform.OS,
    isPad: Platform.OS === 'ios' && Platform.isPad,
    shortestSide: Math.min(width, height),
  });
}

/** 충돌이 사실상 없을 만큼의 임의 문자열. 암호 용도가 아니라 서로 다르기만 하면 된다 */
function newId(): string {
  const rand = (): string => Math.random().toString(36).slice(2, 10);
  return `d_${Date.now().toString(36)}_${rand()}${rand()}`;
}

/**
 * 이 기기의 식별자. 없으면 만들어 저장한다.
 *
 * 저장소를 읽지 못하면 빈 문자열을 돌려준다 — 그때는 판정을 쉰다(deviceVerdict가
 * 'unknown'). 식별에 실패했다고 쓰던 사람을 로그아웃시키지는 않는다.
 */
export async function deviceId(): Promise<string> {
  try {
    const saved = await asyncKeyValue.get(KEY);
    if (saved !== null && saved.trim().length > 0) return saved;
    const made = newId();
    await asyncKeyValue.set(KEY, made);
    return made;
  } catch (error) {
    console.warn('기기 식별자를 읽지 못했습니다:', error);
    return '';
  }
}
