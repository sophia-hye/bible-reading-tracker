// 한 계정 한 기기 — 판단 규칙 (Domain, 순수 함수).
//
// 목적은 계정 돌려쓰기를 막는 것이다(FR-56). 여러 사람이 한 계정을 나눠 쓰면 통독 기록이
// 누구의 것도 아니게 된다.
//
// **마지막에 로그인한 기기가 이긴다.** 새 기기를 거부하는 쪽이 더 강해 보이지만, 폰을
// 잃어버리거나 고장 난 사람이 자기 계정에 못 들어가고 사람이 풀어 줘야 한다. 이쪽은
// 기기 교체가 저절로 해결되면서도, 두 사람이 동시에 쓰면 서로를 끊어 내 결국 한 명만
// 남는다 — 막으려던 것은 그대로 막힌다.
//
// 기기 식별자는 재설치하면 새로 생긴다. 같은 사람이 다시 등록하는 것뿐이라 해가 없다.

export type DeviceVerdict =
  /** 등록된 기기가 나 — 그대로 쓴다 */
  | 'ok'
  /** 내 기기로 등록한다 (등록이 없거나 비어 있다) */
  | 'claim'
  /** 다른 기기가 등록돼 있다 — 이 기기는 로그아웃한다 */
  | 'kicked'
  /** 내 기기를 식별하지 못했다 — 아무것도 하지 않는다 */
  | 'unknown';

export interface DeviceVerdictInput {
  /** 이 기기의 식별자 */
  mine: string;
  /** 서버에 등록된 기기. 없으면 null */
  registered: string | null;
}

export function deviceVerdict({ mine, registered }: DeviceVerdictInput): DeviceVerdict {
  if (mine.trim().length === 0) return 'unknown';
  if (registered === null || registered.trim().length === 0) return 'claim';
  return registered === mine ? 'ok' : 'kicked';
}
