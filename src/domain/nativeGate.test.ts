import { gateLoad } from './nativeGate';

describe('gateLoad — 네이티브 모듈이 없을 때 불러오기를 막는다', () => {
  it('모듈이 없으면 load를 아예 부르지 않는다', () => {
    // Metro는 모듈 수준에서 던진 예외를 치명 오류로 먼저 보고한다. 그래서 try/catch로는
    // 빨간 화면을 막을 수 없다 — 애초에 require를 하지 않는 것이 유일한 방법이다.
    let called = false;
    const result = gateLoad({
      available: false,
      label: '위젯',
      load: () => {
        called = true;
        return 'x';
      },
      warn: () => {},
    });
    expect(called).toBe(false);
    expect(result).toBeNull();
  });

  it('모듈이 없으면 무엇이 왜 빠졌는지 한 번 경고한다', () => {
    const messages: string[] = [];
    gateLoad({
      available: false,
      label: '네이티브 광고',
      load: () => 'x',
      warn: (message) => messages.push(message),
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('네이티브 광고');
    expect(messages[0]).toContain('개발 빌드');
  });

  it('모듈이 있으면 불러온 값을 그대로 돌려준다', () => {
    expect(gateLoad({ available: true, label: '위젯', load: () => 42, warn: () => {} })).toBe(42);
  });

  it('불러오다 터지면 null을 돌려주고 경고한다 — 화면은 살린다', () => {
    const details: unknown[] = [];
    const result = gateLoad({
      available: true,
      label: '위젯',
      load: () => {
        throw new Error('버전 불일치');
      },
      warn: (_message, detail) => details.push(detail),
    });
    expect(result).toBeNull();
    expect(String(details[0])).toContain('버전 불일치');
  });

  it('load가 undefined를 돌려줘도 null로 바꾼다', () => {
    // Metro가 모듈 로드를 치명 오류로 보고한 뒤 require에 undefined를 돌려준 적이 있다.
    // 그대로 넘기면 호출부가 `undefined.default`를 읽어 두 번째 오류를 만든다.
    const result = gateLoad({
      available: true,
      label: '위젯',
      load: () => undefined,
      warn: () => {},
    });
    expect(result).toBeNull();
  });
});
