// src/domain/adUnitConfig.ts 단위 테스트 — 운영 광고 단위를 고르는 규칙.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { adUnitsMissingFor, pickAdUnit } from './adUnitConfig';

const IOS_INTERSTITIAL = 'ca-app-pub-1234567890123456/1111111111';
const IOS_NATIVE = 'ca-app-pub-1234567890123456/2222222222';
const AOS_INTERSTITIAL = 'ca-app-pub-6543210987654321/3333333333';

const BOTH = {
  ios: { interstitial: IOS_INTERSTITIAL, native: IOS_NATIVE },
  android: { interstitial: AOS_INTERSTITIAL, native: '' },
};

describe('플랫폼별 광고 단위 고르기', () => {
  it('같은 플랫폼의 단위를 돌려준다', () => {
    expect(pickAdUnit(BOTH, 'ios', 'interstitial')).toBe(IOS_INTERSTITIAL);
    expect(pickAdUnit(BOTH, 'ios', 'native')).toBe(IOS_NATIVE);
    expect(pickAdUnit(BOTH, 'android', 'interstitial')).toBe(AOS_INTERSTITIAL);
  });

  it('다른 플랫폼의 단위를 섞어 쓰지 않는다', () => {
    // 안드로이드 네이티브는 비어 있다 - iOS 값으로 메우면 노출도 수익도 잡히지 않는다
    expect(pickAdUnit(BOTH, 'android', 'native')).toBeNull();
  });

  it('모르는 플랫폼이면 null', () => {
    expect(pickAdUnit(BOTH, 'web', 'interstitial')).toBeNull();
  });

  it('앞뒤 공백은 떼어 낸다', () => {
    const cfg = { ios: { interstitial: `  ${IOS_INTERSTITIAL}  ` } };
    expect(pickAdUnit(cfg, 'ios', 'interstitial')).toBe(IOS_INTERSTITIAL);
  });
});

describe('쓸 수 없는 값은 거절한다', () => {
  it('구글 테스트 게시자 번호는 거절한다', () => {
    // 모양은 멀쩡하지만 수익이 0이고, 실사용자에게 내보내면 정책 위반이다
    const cfg = { ios: { interstitial: 'ca-app-pub-3940256099942544/1033173712' } };
    expect(pickAdUnit(cfg, 'ios', 'interstitial')).toBeNull();
  });

  it('단위가 아닌 앱 ID(물결표)는 거절한다', () => {
    const cfg = { ios: { interstitial: 'ca-app-pub-1234567890123456~1111111111' } };
    expect(pickAdUnit(cfg, 'ios', 'interstitial')).toBeNull();
  });

  it('모양이 틀린 문자열은 거절한다', () => {
    for (const bad of ['', '   ', 'pub-123/456', 'ca-app-pub-abc/123', 'ca-app-pub-123']) {
      expect(pickAdUnit({ ios: { interstitial: bad } }, 'ios', 'interstitial')).toBeNull();
    }
  });

  it('문자열이 아니면 거절한다', () => {
    expect(pickAdUnit({ ios: { interstitial: 123 } }, 'ios', 'interstitial')).toBeNull();
    expect(pickAdUnit({ ios: { interstitial: null } }, 'ios', 'interstitial')).toBeNull();
  });

  it('설정 자체가 없거나 모양이 아니면 null', () => {
    for (const bad of [undefined, null, 'admob', 42, [], [{ ios: {} }]]) {
      expect(pickAdUnit(bad, 'ios', 'interstitial')).toBeNull();
    }
    expect(pickAdUnit({ ios: null }, 'ios', 'interstitial')).toBeNull();
    expect(pickAdUnit({}, 'ios', 'interstitial')).toBeNull();
  });
});

describe('출시 전 점검', () => {
  it('플랫폼에 단위가 하나라도 있으면 미설정이 아니다', () => {
    expect(adUnitsMissingFor(BOTH, 'ios')).toBe(false);
    expect(adUnitsMissingFor(BOTH, 'android')).toBe(false);
  });

  it('둘 다 비었으면 미설정이다', () => {
    expect(adUnitsMissingFor({ ios: { interstitial: '', native: '' } }, 'ios')).toBe(true);
    expect(adUnitsMissingFor(undefined, 'ios')).toBe(true);
  });

  it('테스트 단위만 채워 둔 것은 미설정으로 본다', () => {
    const cfg = {
      ios: {
        interstitial: 'ca-app-pub-3940256099942544/1033173712',
        native: 'ca-app-pub-3940256099942544/2247696110',
      },
    };
    expect(adUnitsMissingFor(cfg, 'ios')).toBe(true);
  });
});

describe('app.json에 들어 있는 실제 설정', () => {
  // 오타 하나로 광고가 조용히 0이 되는 자리다 - 설정 파일 자체를 규칙에 걸어 둔다
  const appJson = JSON.parse(
    readFileSync(join(__dirname, '..', '..', 'app.json'), 'utf8'),
  ) as { expo: { extra: { admob: unknown } } };
  const admob = appJson.expo.extra.admob;

  it.each(['ios', 'android'])('%s의 두 단위가 모두 유효하다', (os) => {
    expect(pickAdUnit(admob, os, 'interstitial')).not.toBeNull();
    expect(pickAdUnit(admob, os, 'native')).not.toBeNull();
  });

  it('플랫폼끼리 같은 단위를 쓰지 않는다', () => {
    for (const kind of ['interstitial', 'native'] as const) {
      expect(pickAdUnit(admob, 'ios', kind)).not.toBe(pickAdUnit(admob, 'android', kind));
    }
  });

  it('한 플랫폼 안에서 전면과 네이티브가 다르다', () => {
    for (const os of ['ios', 'android']) {
      expect(pickAdUnit(admob, os, 'interstitial')).not.toBe(pickAdUnit(admob, os, 'native'));
    }
  });
});
