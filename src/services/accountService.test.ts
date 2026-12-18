import { deleteAccount } from './accountService';

interface Recorder {
  steps: string[];
}

function ports(
  rec: Recorder,
  overrides: {
    remoteFails?: boolean;
    signOutFails?: boolean;
    remote?: null;
  } = {},
) {
  return {
    remote:
      overrides.remote === null
        ? null
        : {
            async deleteAccount(): Promise<void> {
              rec.steps.push('remote');
              if (overrides.remoteFails === true) throw new Error('서버가 거절했습니다');
            },
          },
    deleteLocal: (): void => {
      rec.steps.push('local');
    },
    signOut: async (): Promise<void> => {
      rec.steps.push('signOut');
      if (overrides.signOutFails === true) throw new Error('세션을 끊지 못했습니다');
    },
  };
}

describe('deleteAccount', () => {
  it('서버 → 로컬 → 로그아웃 순서로 지운다', async () => {
    const rec: Recorder = { steps: [] };

    await deleteAccount(ports(rec));

    expect(rec.steps).toEqual(['remote', 'local', 'signOut']);
  });

  it('서버 삭제가 실패하면 로컬을 지우지 않고 오류를 올린다 — 서버에 남은 계정의 기록을 기기에서만 지우면 복구할 길이 없다', async () => {
    const rec: Recorder = { steps: [] };

    await expect(deleteAccount(ports(rec, { remoteFails: true }))).rejects.toThrow(
      '서버가 거절했습니다',
    );

    expect(rec.steps).toEqual(['remote']);
  });

  it('서버가 연결되지 않았으면 아무것도 지우지 않고 오류를 올린다', async () => {
    const rec: Recorder = { steps: [] };

    await expect(deleteAccount(ports(rec, { remote: null }))).rejects.toThrow();

    expect(rec.steps).toEqual([]);
  });

  it('로그아웃이 실패해도 던지지 않는다 — 계정과 기록은 이미 사라졌으므로 실패로 보이면 사용자가 다시 누른다', async () => {
    const rec: Recorder = { steps: [] };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(deleteAccount(ports(rec, { signOutFails: true }))).resolves.toBeUndefined();

    expect(rec.steps).toEqual(['remote', 'local', 'signOut']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
