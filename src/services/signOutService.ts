// 로그아웃하기 전에 한 번 더 올린다 (Application).
//
// 로그아웃은 기기의 기록을 지우지 않는다 - 사용자별로 남아 있어 다시 로그인하면 그대로
// 이어진다(readingStore.signOut). 그래도 올려 두는 편이 낫다. 로그아웃한 뒤 앱을 지우거나
// 다른 기기에서 로그인하면, 아직 올리지 못한 것은 그 기기에만 남아 있기 때문이다.
//
// 포트로 받는 이유: 지켜야 할 것은 "무엇을 먼저 하는가"와 "어디서 멈추는가"뿐이다.

export interface SignOutPorts {
  /** 쌓인 변경을 서버로 올린다. **올렸는지 돌려준다** */
  sync: () => Promise<boolean>;
  /** 세션을 끝낸다 */
  signOut: () => Promise<void>;
}

export interface SignOutResult {
  /** 마지막 동기화가 됐는가. 안 됐으면 화면이 알려 준다 */
  synced: boolean;
}

/**
 * 동기화를 한 번 돌리고 로그아웃한다.
 *
 * **동기화 실패는 로그아웃을 막지 않는다.** 기기의 기록이 지워지지 않으니 못 올렸다고
 * 가둘 이유가 없다 - 망이 없는 곳에서 영영 로그아웃하지 못하는 쪽이 나쁘다. 대신 못 올렸다고
 * 돌려주어 화면이 사실대로 말하게 한다.
 *
 * **로그아웃 실패는 올린다.** 이것만은 삼키면 안 된다. 로그아웃된 줄 알고 폰을 넘겨주는
 * 일이 생긴다.
 */
export async function signOutAfterSync(ports: SignOutPorts): Promise<SignOutResult> {
  let synced = false;
  try {
    synced = await ports.sync();
  } catch (error) {
    // 동기화가 오류를 올리는 길은 없을 테지만, 그것 때문에 로그아웃이 막히면 안 된다
    console.warn('로그아웃 전 동기화에 실패했습니다:', error);
  }

  await ports.signOut();
  return { synced };
}
