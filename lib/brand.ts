// 앱 이름은 시작 화면, 공유 카드, 공유 문구, 스토어 메타데이터에 흩어진다. 한 군데서만
// 바뀌도록 여기 모은다 — 이름이 확정되기 전까지 세 곳의 문자열이 서로 어긋나 있었다.
//
// 이름의 뜻: 통독의 단위가 곧 이름이다(장 체크·절 체크). 1,189장 도표와 같은 말을 쓴다.

/** 사용자에게 보이는 앱 이름 */
export const APP_NAME = '한장한절';

/**
 * 영문 표기. 로마자 음차가 아니라 뜻을 그대로 옮긴 말이다 — 음차는 영어권에서 뜻도 발음도
 * 전달되지 않아 이름값을 잃는다. 해외 스토어 표시 이름은 아직 쓰지 않는다(스토어프런트별로
 * 현지화되므로 해외 출시를 정할 때 그 시점의 시장을 보고 결정한다).
 */
export const APP_NAME_EN = 'One Chapter, One Verse';

/** 시작 화면과 공유 카드에 함께 놓는 한 줄 */
export const APP_TAGLINE = '한 절씩, 끝까지';

/** 같은 뜻의 영어 한 줄 — 공유 카드는 쓰는 말로 나가야 남에게 보일 때 읽힌다 */
export const APP_TAGLINE_EN = 'One verse at a time, all the way through';

/** 지금 말로 된 앱 이름 */
export function appName(locale: 'ko' | 'en'): string {
  return locale === 'en' ? APP_NAME_EN : APP_NAME;
}

/** 지금 말로 된 한 줄 */
export function appTagline(locale: 'ko' | 'en'): string {
  return locale === 'en' ? APP_TAGLINE_EN : APP_TAGLINE;
}
