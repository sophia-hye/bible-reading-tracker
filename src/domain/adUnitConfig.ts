// app.json의 extra.admob에서 광고 단위 ID를 고르는 규칙 — 순수 함수 (Domain).
//
// 광고 단위는 AdMob 앱마다 발급되고, AdMob 앱은 플랫폼마다 따로 만든다.
// 그래서 iOS 빌드가 안드로이드 단위를 쓰면 노출도 수익도 잡히지 않는다 —
// 오류가 나는 게 아니라 조용히 0으로 남으므로, 플랫폼을 섞지 않도록 여기서 가른다.
//
// 설정 모양:
//   "admob": {
//     "ios":     { "interstitial": "ca-app-pub-…/…", "native": "ca-app-pub-…/…" },
//     "android": { "interstitial": "ca-app-pub-…/…", "native": "ca-app-pub-…/…" }
//   }

export type AdUnitKind = 'interstitial' | 'native';

/** 단위 ID로 받아들일 수 있는 모양인가 — AdMob 단위는 `ca-app-pub-<앱>/<단위>` 꼴이다 */
const UNIT_PATTERN = /^ca-app-pub-\d+\/\d+$/;

/**
 * 구글이 문서에 공개한 테스트 게시자 번호. 운영 설정에 이 값이 들어오면 거절한다 —
 * 모양은 멀쩡해서 통과하지만 수익은 0이고, 실사용자에게 내보내면 정책 위반이다.
 */
const TEST_PUBLISHER = 'ca-app-pub-3940256099942544';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * 이 플랫폼·이 종류의 운영 광고 단위 ID. 설정이 없거나 모양이 틀리면 `null`.
 *
 * `null`을 받은 호출부는 그 자리에 광고를 띄우지 않는다 — 실사용자에게 구글 테스트
 * 광고를 내보내는 것은 그 자체로 AdMob 정책 위반이고, 수익도 보고서에도 남지 않는다.
 */
export function pickAdUnit(admob: unknown, os: string, kind: AdUnitKind): string | null {
  const root = asRecord(admob);
  if (root === null) return null;
  const perOs = asRecord(root[os]);
  if (perOs === null) return null;
  const value = perOs[kind];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!UNIT_PATTERN.test(trimmed)) return null;
  if (trimmed.startsWith(`${TEST_PUBLISHER}/`)) return null;
  return trimmed;
}

/** 이 플랫폼에 운영 단위가 하나도 없는가 — 출시 전 점검용 */
export function adUnitsMissingFor(admob: unknown, os: string): boolean {
  return pickAdUnit(admob, os, 'interstitial') === null && pickAdUnit(admob, os, 'native') === null;
}
