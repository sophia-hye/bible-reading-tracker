// "이 그룹의 명단을 어디까지 봤는가"를 기기에 적어 둔다 (Application).
//
// 적어 두는 값은 시각이 아니라 **그때 명단에서 가장 나중이던 가입 시각**이다. 기기 시계를
// 쓰지 않는 이유는 src/domain/newMembers.ts에 적어 두었다.
//
// 이 값이 없거나 못 읽어도 명단은 그대로 떠야 한다. 표를 못 붙이는 것은 참을 수 있지만,
// 저장소 하나 때문에 그룹 화면이 비는 것은 안 된다.

import type { KeyValueStore } from './keyValue';

const PREFIX = 'brt.seenJoin.';

export function seenJoinKey(groupId: string): string {
  return `${PREFIX}${groupId}`;
}

function readable(iso: string): boolean {
  return iso !== '' && Number.isFinite(Date.parse(iso));
}

/** 어디까지 봤는지. 적어 둔 적이 없거나 못 읽으면 빈 값 — 그러면 아무도 새 사람이 아니다 */
export async function readSeenJoin(store: KeyValueStore, groupId: string): Promise<string> {
  try {
    return (await store.get(seenJoinKey(groupId))) ?? '';
  } catch (error) {
    console.warn('본 자리를 읽지 못했습니다:', error);
    return '';
  }
}

/**
 * 어디까지 봤는지 적는다.
 *
 * **뒤로 가지 않는다.** 이미 적힌 것보다 앞선 값으로 덮으면 봤던 사람이 다시 새 사람이 된다 —
 * 명단이 아직 덜 불러와진 사이에 쓰이면 생길 수 있는 일이다.
 */
export async function writeSeenJoin(
  store: KeyValueStore,
  groupId: string,
  latestJoin: string,
): Promise<void> {
  if (!readable(latestJoin)) return;
  try {
    const current = (await store.get(seenJoinKey(groupId))) ?? '';
    if (readable(current) && Date.parse(current) >= Date.parse(latestJoin)) return;
    await store.set(seenJoinKey(groupId), latestJoin);
  } catch (error) {
    console.warn('본 자리를 적지 못했습니다:', error);
  }
}
