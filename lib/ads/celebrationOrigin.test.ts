import { celebrationOrigin, rememberCelebrationOrigin } from './celebrationOrigin';

describe('rememberCelebrationOrigin', () => {
  it('본문 리더에서 뜬 축하는 리더 자리로 본다', () => {
    rememberCelebrationOrigin(['reader', '1', '1']);
    expect(celebrationOrigin()).toBe('reader');
  });

  it('탭 묶음은 건너뛰고 그 안의 화면을 본다 — QT가 탭이 되어도 광고가 끼지 않도록', () => {
    rememberCelebrationOrigin(['(tabs)', 'qt']);
    expect(celebrationOrigin()).toBe('qt');
  });

  it('탭 밖의 QT 쓰기 화면도 같은 자리다', () => {
    rememberCelebrationOrigin(['qt', '2026-12-17']);
    expect(celebrationOrigin()).toBe('qt');
  });

  it('적히지 않은 화면은 축하 자리다', () => {
    rememberCelebrationOrigin(['(tabs)', 'records']);
    expect(celebrationOrigin()).toBe('celebration');
  });

  it('루트에서 떠도 축하 자리다', () => {
    rememberCelebrationOrigin([]);
    expect(celebrationOrigin()).toBe('celebration');
    rememberCelebrationOrigin(['(tabs)']);
    expect(celebrationOrigin()).toBe('celebration');
  });

  it('앞서 적어 둔 자리를 덮어쓴다 — 지난 축하의 자리가 남으면 안 된다', () => {
    rememberCelebrationOrigin(['reader', '1', '1']);
    rememberCelebrationOrigin(['(tabs)', 'index']);
    expect(celebrationOrigin()).toBe('celebration');
  });
});
