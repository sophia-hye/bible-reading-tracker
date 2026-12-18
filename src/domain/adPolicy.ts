// 광고를 언제·어디에 띄울지 — 순수 함수 (Domain). FR-47·48.
//
// 광고 SDK를 부르지 않는다. "지금 띄워도 되는가"만 판정하고, 실제 노출은 lib/ads가 한다.
// 정책을 한곳에 모아 두는 이유: AdMob 정책 위반은 광고 송출 중지로 이어지고(계획서 §10),
// 교회 앱에서 본문·기도제목에 광고가 끼는 사고는 한 번으로 신뢰를 잃는다.

/** 광고를 띄울 수 있는 자리와, 띄우면 안 되는 자리 */
export type AdPlacement =
  // 허용 — 계획서 §9.2
  | 'celebration' // 완독·배지 축하 화면(전면)
  | 'stats' // 통계 화면 하단(네이티브)
  | 'overview' // 개요 화면 하단(네이티브)
  // 금지 — 읽고 기도하고 나누는 흐름을 광고로 끊지 않는다
  | 'reader'
  | 'qt'
  | 'prayer'
  | 'feed'
  // 금지 — AdMob이 앱 로드·종료 시점 전면광고를 금지한다
  | 'appOpen'
  | 'appExit';

/** 전면광고를 허용하는 자리 */
const INTERSTITIAL_PLACEMENTS: readonly AdPlacement[] = ['celebration'];
/** 네이티브 광고를 허용하는 자리 */
const NATIVE_PLACEMENTS: readonly AdPlacement[] = ['stats', 'overview'];

/** 하루에 띄울 수 있는 전면광고 수 — 계획서의 "하루 1~2회" */
export const INTERSTITIAL_DAILY_CAP = 2;
/** 전면광고 사이에 두는 최소 간격 */
export const INTERSTITIAL_COOLDOWN_MS = 30 * 60 * 1000;

/** 전면광고를 몇 번, 언제 띄웠는지 — 기기에 저장해 두고 빈도를 지킨다 */
export interface AdFrequency {
  /** 'YYYY-MM-DD' — shownToday가 어느 날의 횟수인지 */
  day: string;
  shownToday: number;
  /** 마지막 노출 시각(ISO) */
  lastShownAt: string | null;
}

export const NO_ADS_SHOWN: AdFrequency = { day: '', shownToday: 0, lastShownAt: null };

/** 이 자리에 광고를 둘 수 있는가 — 포맷과 무관한 금지 위치 판정 */
export function isAdAllowed(placement: AdPlacement): boolean {
  return INTERSTITIAL_PLACEMENTS.includes(placement) || NATIVE_PLACEMENTS.includes(placement);
}

function instantOf(iso: string | null): number | null {
  if (typeof iso !== 'string' || iso === '') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** ISO 시각의 날짜 부분 — 빈도 집계의 하루 경계(UTC) */
function dayOf(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * 지금 전면광고를 띄워도 되는가.
 *
 * 하루 횟수 상한과 쿨다운을 둘 다 지킨다. 쿨다운은 절대 시간이라 자정을 넘어도 이어진다 —
 * 날이 바뀌었다고 5분 전에 본 광고를 또 띄우지 않는다.
 */
export function canShowInterstitial(
  frequency: AdFrequency,
  nowISO: string,
  premium: boolean,
): boolean {
  if (premium) return false;
  const now = instantOf(nowISO);
  // 시계를 읽을 수 없으면 빈도를 지킬 수 없다 — 띄우지 않는다
  if (now === null) return false;

  if (frequency.day === dayOf(now) && frequency.shownToday >= INTERSTITIAL_DAILY_CAP) return false;

  if (frequency.lastShownAt !== null) {
    const last = instantOf(frequency.lastShownAt);
    // 마지막 노출 시각이 깨져 있으면 방금 띄웠을 수도 있다고 보고 기다린다
    if (last === null) return false;
    if (now - last < INTERSTITIAL_COOLDOWN_MS) return false;
  }

  return true;
}

/** 전면광고를 띄운 뒤의 빈도 상태 — 받은 값을 바꾸지 않고 새로 만든다 */
export function afterInterstitial(frequency: AdFrequency, nowISO: string): AdFrequency {
  const now = instantOf(nowISO);
  if (now === null) return frequency;
  const today = dayOf(now);
  const shownToday = frequency.day === today ? frequency.shownToday : 0;
  return { day: today, shownToday: shownToday + 1, lastShownAt: nowISO };
}

/** 이 화면에 네이티브 광고를 띄워도 되는가 */
export function canShowNative(placement: AdPlacement, premium: boolean): boolean {
  if (premium) return false;
  return NATIVE_PLACEMENTS.includes(placement);
}

/**
 * 광고 요청 전역 설정 (FR-48).
 *
 * 콘텐츠 등급을 G로 묶어 도박·주류·소개팅 같은 민감 카테고리를 걸러내고,
 * 미성년이 섞여 쓰는 앱이므로 연령 처리 태그를 `child`로 둔다.
 * (예전의 TFCD/TFUA 두 플래그는 폐기되어 `ageRestrictedTreatment` 하나로 합쳐졌다.)
 *
 * `child`는 아동 대상 처리이므로 광고 식별자 기반 추적이 금지된다 — 그래서 이 앱은
 * iOS 추적 권한(ATT) 팝업을 띄우지 않는다. 추적하지 않으면서 권한을 묻는 것은
 * 심사에서 지적 대상이고, 아동 대상 트래픽에서 IDFA를 받는 것은 COPPA 위반 소지가 있다.
 *
 * 여기 적는 키는 SDK가 **실제로 전달하는 것만** 둔다. 17.5의
 * `validateAdRequestConfiguration`은 `maxAdContentRating`·`ageRestrictedTreatment`·
 * 구버전 두 태그·`testDeviceIdentifiers`만 추려 넘기고 나머지는 조용히 버린다.
 * 타입에는 있어도 전달되지 않는 키를 여기 적어 두면 "껐다"는 거짓 안심만 남는다.
 */
export const AD_REQUEST_CONFIG = {
  maxAdContentRating: 'G',
  ageRestrictedTreatment: 'child',
} as const;
