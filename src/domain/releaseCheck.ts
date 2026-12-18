/**
 * 기계로 가릴 수 있는 출시 차단 항목.
 *
 * 서류·심사·법률 검토처럼 사람이 해야 하는 일은 여기서 가리지 못한다. 여기서 보는 것은
 * "저장소 안에 적혀 있어야 할 값이 비어 있는가"뿐이다. 그런 값은 비어 있어도 앱이 조용히
 * 돌아가기 때문에, 제출하고 나서야 리젝으로 알게 된다.
 */

/** 구글이 나눠 주는 테스트 광고 게시자 번호. 이 번호로 나가면 수익이 0이다 */
const GOOGLE_TEST_PUBLISHER = 'ca-app-pub-3940256099942544';

export interface ReleaseBlocker {
  /** 어디를 고쳐야 하는가 */
  readonly where: string;
  /** 무엇이 막고 있는가 */
  readonly what: string;
}

export interface ReleaseCheckInput {
  /** app.json의 expo.extra. 모양을 믿지 않는다 */
  readonly extra: unknown;
  /** 개인정보처리방침 전문 */
  readonly policyText: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 스토어에 낼 수 있는 주소인가 */
function checkUrl(blockers: ReleaseBlocker[], where: string, value: unknown, label: string): void {
  const url = text(value);
  if (url === '') {
    blockers.push({ where, what: `${label} 주소가 비어 있습니다` });
    return;
  }
  if (!url.startsWith('https://')) {
    blockers.push({ where, what: `${label} 주소가 https가 아닙니다: ${url}` });
  }
}

function checkAdUnits(blockers: ReleaseBlocker[], admob: Record<string, unknown> | null): void {
  if (admob === null) {
    blockers.push({ where: 'app.json > extra.admob', what: '광고 단위 설정이 없습니다' });
    return;
  }
  for (const platform of ['ios', 'android']) {
    const units = record(admob[platform]);
    if (units === null) {
      blockers.push({
        where: `app.json > extra.admob.${platform}`,
        what: '광고 단위 설정이 없습니다',
      });
      continue;
    }
    for (const kind of ['interstitial', 'native']) {
      const where = `app.json > extra.admob.${platform}.${kind}`;
      const id = text(units[kind]);
      if (id === '') {
        blockers.push({ where, what: '광고 단위 ID가 비어 있습니다' });
        continue;
      }
      if (id.startsWith(GOOGLE_TEST_PUBLISHER)) {
        blockers.push({ where, what: '구글 테스트 광고 ID가 남아 있습니다' });
      }
    }
  }
}

/**
 * 방침에 남은 빈칸 수.
 *
 * 문서 머리말이 "`{{ }}`로 묶인 곳은 채워야 한다"고 설명하므로, 속이 빈 표기는 세지 않는다.
 * 그것까지 세면 다 채워도 영영 통과하지 못한다.
 */
function countBlanks(policyText: string): number {
  return [...policyText.matchAll(/\{\{\s*\S[^}]*\}\}/g)].length;
}

/** 막는 것들. 빈 목록이면 저장소 쪽은 준비된 것이다 */
export function releaseBlockers({ extra, policyText }: ReleaseCheckInput): ReleaseBlocker[] {
  const blockers: ReleaseBlocker[] = [];
  const root = record(extra);
  const legal = record(root?.legal);

  if (legal === null) {
    blockers.push({ where: 'app.json > extra.legal', what: '약관·방침 주소 설정이 없습니다' });
  } else {
    checkUrl(blockers, 'app.json > extra.legal.privacyUrl', legal.privacyUrl, '개인정보처리방침');
    checkUrl(blockers, 'app.json > extra.legal.termsUrl', legal.termsUrl, '이용약관');
  }

  checkAdUnits(blockers, record(root?.admob));

  const blanks = countBlanks(policyText);
  if (blanks > 0) {
    blockers.push({
      where: 'docs/legal/privacy-policy.md',
      what: `채우지 않은 빈칸이 ${blanks}개 남아 있습니다`,
    });
  }

  return blockers;
}
