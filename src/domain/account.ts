// 계정 탈퇴를 지금 쓸 수 있는가 (순수 판정).
//
// 화면에서 조건을 세 번 따지지 않도록 한 군데로 모은다. "왜 쓸 수 없는가"까지 돌려주는
// 이유는 안내 문구가 달라야 하기 때문이다 — 게스트에게 "서버가 없다"고 말하면 제 계정이
// 지워지지 않은 것으로 읽는다.

/** 탈퇴를 쓸 수 있는지, 못 쓰면 왜 */
export type DeletionAvailability =
  /** 지울 수 있다 */
  | 'ok'
  /** 로그인하지 않았다 — 지울 계정이 없다 (기기 안의 기록은 앱을 지우면 사라진다) */
  | 'guest'
  /** 서버 설정이 없는 빌드 — 지운 척하면 계정이 서버에 남는다 */
  | 'unavailable';

export interface DeletionContext {
  signedIn: boolean;
  remoteConfigured: boolean;
}

/**
 * 게스트 판정이 서버 판정보다 앞선다. 둘 다 아닐 때 "서버가 없다"를 먼저 말하면
 * 계정이 있는 줄로 오해하게 된다 — 없는 계정부터 알려 준다.
 */
export function deletionAvailability(context: DeletionContext): DeletionAvailability {
  if (!context.signedIn) return 'guest';
  if (!context.remoteConfigured) return 'unavailable';
  return 'ok';
}
