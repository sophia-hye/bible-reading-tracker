import { releaseBlockers } from './releaseCheck';

const READY_EXTRA = {
  legal: {
    termsUrl: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
    privacyUrl: 'https://hanjanghanjeol.example/privacy',
  },
  admob: {
    ios: {
      interstitial: 'ca-app-pub-3994575137849403/3169093276',
      native: 'ca-app-pub-3994575137849403/2159263931',
    },
    android: {
      interstitial: 'ca-app-pub-3994575137849403/1804040713',
      native: 'ca-app-pub-3994575137849403/2239154980',
    },
  },
};

const READY_POLICY = '# 개인정보처리방침\n\n문의: hello@example.com\n';

/** 막는 것들을 한 줄로 이어 붙인다 - 어느 검사가 걸렸는지 보려고 */
function reasons(...args: Parameters<typeof releaseBlockers>): string {
  return releaseBlockers(...args)
    .map((b) => `${b.where}: ${b.what}`)
    .join(' | ');
}

describe('releaseBlockers — 기계로 가릴 수 있는 출시 차단 항목', () => {
  it('다 갖춰지면 막는 것이 없다', () => {
    expect(releaseBlockers({ extra: READY_EXTRA, policyText: READY_POLICY })).toEqual([]);
  });

  it('개인정보처리방침 주소가 비면 막는다', () => {
    // 자동 갱신 구독 화면에 이 링크가 없으면 제출 즉시 리젝이다 (Apple 3.1.2)
    const extra = { ...READY_EXTRA, legal: { ...READY_EXTRA.legal, privacyUrl: '' } };
    expect(reasons({ extra, policyText: READY_POLICY })).toContain('privacyUrl');
  });

  it('주소가 공백뿐이어도 비어 있는 것으로 본다', () => {
    const extra = { ...READY_EXTRA, legal: { ...READY_EXTRA.legal, privacyUrl: '   ' } };
    expect(releaseBlockers({ extra, policyText: READY_POLICY })).toHaveLength(1);
  });

  it('https가 아니면 막는다', () => {
    // 스토어 심사는 평문 http 링크를 받아 주지 않는다
    const extra = {
      ...READY_EXTRA,
      legal: { ...READY_EXTRA.legal, privacyUrl: 'http://example.com/privacy' },
    };
    expect(reasons({ extra, policyText: READY_POLICY })).toContain('https');
  });

  it('이용약관 주소가 비면 막는다', () => {
    const extra = {
      ...READY_EXTRA,
      legal: { termsUrl: '', privacyUrl: READY_EXTRA.legal.privacyUrl },
    };
    expect(reasons({ extra, policyText: READY_POLICY })).toContain('termsUrl');
  });

  it('구글 테스트 광고 ID가 남아 있으면 막는다', () => {
    // 테스트 ID로 출시하면 광고가 나가도 수익이 0이고, 실제 ID로 바꾸려면 다시 빌드해야 한다
    const extra = {
      ...READY_EXTRA,
      admob: {
        ...READY_EXTRA.admob,
        ios: {
          interstitial: 'ca-app-pub-3940256099942544/4411468910',
          native: 'ca-app-pub-3994575137849403/2159263931',
        },
      },
    };
    expect(reasons({ extra, policyText: READY_POLICY })).toContain('테스트');
  });

  it('광고 단위가 빠지면 막는다', () => {
    const extra = {
      ...READY_EXTRA,
      admob: { ...READY_EXTRA.admob, android: { interstitial: '', native: '' } },
    };
    expect(releaseBlockers({ extra, policyText: READY_POLICY }).length).toBeGreaterThan(0);
  });

  it('방침에 채우지 않은 빈칸이 남아 있으면 세어서 막는다', () => {
    const policy = '사업자명: {{사업자명}}\n문의: {{문의 이메일}}\n주소: {{사업장 주소}}\n';
    expect(reasons({ extra: READY_EXTRA, policyText: policy })).toContain('3');
  });

  it('안내 문장의 빈 표기는 빈칸으로 세지 않는다', () => {
    // 문서 머리말이 "`{{ }}`로 묶인 곳은"이라고 설명한다. 이것까지 빈칸으로 세면
    // 다 채워도 영영 통과하지 못한다
    expect(
      releaseBlockers({ extra: READY_EXTRA, policyText: '`{{ }}`로 묶인 곳은 채워야 합니다.\n' }),
    ).toEqual([]);
  });

  it('설정 모양이 달라도 터지지 않고 막는다', () => {
    for (const extra of [undefined, null, 'legal', 42, {}, { legal: 'nope', admob: [] }]) {
      expect(() => releaseBlockers({ extra, policyText: READY_POLICY })).not.toThrow();
      expect(releaseBlockers({ extra, policyText: READY_POLICY }).length).toBeGreaterThan(0);
    }
  });
});
