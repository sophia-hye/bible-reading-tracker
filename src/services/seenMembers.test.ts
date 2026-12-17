import { readSeenJoin, seenJoinKey, writeSeenJoin } from './seenMembers';
import { createMemoryStore } from './testing/memoryStore';

describe('seenJoinKey', () => {
  it('그룹마다 자리가 다르다', () => {
    expect(seenJoinKey('g1')).not.toBe(seenJoinKey('g2'));
  });
});

describe('readSeenJoin', () => {
  it('적어 둔 적이 없으면 빈 값이다', async () => {
    await expect(readSeenJoin(createMemoryStore(), 'g1')).resolves.toBe('');
  });

  it('적어 둔 것을 그대로 돌려준다', async () => {
    const store = createMemoryStore({ [seenJoinKey('g1')]: '2026-12-10T00:00:00+00:00' });
    await expect(readSeenJoin(store, 'g1')).resolves.toBe('2026-12-10T00:00:00+00:00');
  });

  it('저장소가 고장나도 빈 값으로 넘어간다', async () => {
    // 표를 못 붙이는 것은 참을 수 있지만, 명단이 안 뜨는 것은 안 된다
    const store = createMemoryStore();
    store.failReads();
    await expect(readSeenJoin(store, 'g1')).resolves.toBe('');
  });
});

describe('writeSeenJoin', () => {
  it('적어 둔다', async () => {
    const store = createMemoryStore();
    await writeSeenJoin(store, 'g1', '2026-12-17T09:00:00+00:00');
    expect(store.raw()[seenJoinKey('g1')]).toBe('2026-12-17T09:00:00+00:00');
  });

  it('뒤로 가지 않는다', async () => {
    // 이미 본 뒤에 옛 값을 덮어쓰면, 봤던 사람이 다시 새 사람이 된다
    const store = createMemoryStore({ [seenJoinKey('g1')]: '2026-12-17T09:00:00+00:00' });
    await writeSeenJoin(store, 'g1', '2026-12-10T00:00:00+00:00');
    expect(store.raw()[seenJoinKey('g1')]).toBe('2026-12-17T09:00:00+00:00');
  });

  it('빈 값은 적지 않는다', async () => {
    const store = createMemoryStore();
    await writeSeenJoin(store, 'g1', '');
    expect(store.raw()[seenJoinKey('g1')]).toBeUndefined();
  });

  it('읽을 수 없는 값으로 덮지 않는다', async () => {
    const store = createMemoryStore({ [seenJoinKey('g1')]: '2026-12-17T09:00:00+00:00' });
    await writeSeenJoin(store, 'g1', '어제');
    expect(store.raw()[seenJoinKey('g1')]).toBe('2026-12-17T09:00:00+00:00');
  });

  it('저장소가 고장나도 터지지 않는다', async () => {
    const store = createMemoryStore();
    store.failWrites();
    await expect(writeSeenJoin(store, 'g1', '2026-12-17T09:00:00+00:00')).resolves.toBeUndefined();
  });
});
