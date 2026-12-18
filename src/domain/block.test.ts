import { blockedKey, hiddenKeysOf, isBlockable, withBlocks } from './block';

describe('blockedKey', () => {
  it('신고가 쓰는 열쇠와 같은 모양이다 — 한 자루로 거른다', () => {
    expect(blockedKey('u2')).toBe('user:u2');
  });
});

describe('hiddenKeysOf', () => {
  it('차단한 사람들을 열쇠로 바꾼다', () => {
    expect(hiddenKeysOf(['u2', 'u3'])).toEqual(new Set(['user:u2', 'user:u3']));
  });

  it('아무도 차단하지 않았으면 빈 자루다', () => {
    expect(hiddenKeysOf([]).size).toBe(0);
  });
});

describe('withBlocks', () => {
  it('신고로 감춘 것과 차단한 사람을 한 자루에 담는다', () => {
    expect(withBlocks(new Set(['post:p1']), ['u2'])).toEqual(new Set(['post:p1', 'user:u2']));
  });

  it('들어온 자루를 건드리지 않는다 — 스토어가 같은 자루를 들고 있다', () => {
    const before = new Set(['post:p1']);
    withBlocks(before, ['u2']);
    expect(before).toEqual(new Set(['post:p1']));
  });

  it('이미 있는 열쇠는 늘지 않는다', () => {
    expect(withBlocks(new Set(['user:u2']), ['u2']).size).toBe(1);
  });
});

describe('isBlockable', () => {
  it('남은 차단할 수 있다', () => {
    expect(isBlockable('u2', 'u1')).toBe(true);
  });

  it('나는 차단할 수 없다', () => {
    expect(isBlockable('u1', 'u1')).toBe(false);
  });

  it('누군지 모르면 차단할 수 없다 — 그룹을 나가 이름만 사라진 글이 아니라 id가 없는 경우다', () => {
    expect(isBlockable(null, 'u1')).toBe(false);
  });

  it('로그인하지 않았으면 차단할 수 없다', () => {
    expect(isBlockable('u2', 'local')).toBe(false);
  });
});
