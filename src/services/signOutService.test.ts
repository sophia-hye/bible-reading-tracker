import { signOutAfterSync, type SignOutPorts } from './signOutService';

function ports(over: Partial<SignOutPorts> = {}): SignOutPorts & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async sync() {
      calls.push('sync');
      return true;
    },
    async signOut() {
      calls.push('signOut');
    },
    ...over,
  };
}

describe('signOutAfterSync', () => {
  it('동기화를 먼저 하고 로그아웃한다', async () => {
    const p = ports();
    await signOutAfterSync(p);
    expect(p.calls).toEqual(['sync', 'signOut']);
  });

  it('동기화가 되면 올렸다고 알린다', async () => {
    await expect(signOutAfterSync(ports())).resolves.toEqual({ synced: true });
  });

  it('동기화가 못 올렸다고 해도 로그아웃은 한다', async () => {
    // 기기의 기록은 지워지지 않으므로 못 올렸다고 가둘 이유가 없다.
    // 비행기 안에서 영영 로그아웃하지 못하는 쪽이 나쁘다
    const calls: string[] = [];
    const result = await signOutAfterSync({
      sync: () => {
        calls.push('sync');
        return Promise.resolve(false);
      },
      async signOut() {
        calls.push('signOut');
      },
    });
    expect(calls).toEqual(['sync', 'signOut']);
    expect(result).toEqual({ synced: false });
  });

  it('동기화가 터져도 로그아웃은 한다', async () => {
    // 지금은 터지지 않게 돼 있지만, 그것 때문에 로그아웃이 막히면 안 된다
    const calls: string[] = [];
    const result = await signOutAfterSync({
      sync: () => {
        calls.push('sync');
        return Promise.reject(new Error('망 없음'));
      },
      async signOut() {
        calls.push('signOut');
      },
    });
    expect(calls).toEqual(['sync', 'signOut']);
    expect(result).toEqual({ synced: false });
  });

  it('로그아웃이 실패하면 오류를 올린다', async () => {
    // 이건 삼키면 안 된다. 로그아웃된 줄 알고 폰을 넘겨주면 큰일이다
    await expect(
      signOutAfterSync({
        async sync() {
          return true;
        },
        signOut: () => Promise.reject(new Error('로그아웃 실패')),
      }),
    ).rejects.toThrow('로그아웃 실패');
  });

  it('못 올린 뒤에도 로그아웃 실패는 올린다', async () => {
    await expect(
      signOutAfterSync({
        sync: () => Promise.resolve(false),
        signOut: () => Promise.reject(new Error('로그아웃 실패')),
      }),
    ).rejects.toThrow('로그아웃 실패');
  });
});
