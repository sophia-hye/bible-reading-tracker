/**
 * 약관 동의 (FR-38).
 *
 * Google Play의 UGC 정책은 "이용자가 콘텐츠를 만들거나 올리기 전에 약관에 동의하게 할 것"을
 * 요구한다. 신고·차단과 달리 이것은 코드보다 글이 하는 일이 크지만, 동의를 받았다는 사실은
 * 코드가 남겨야 한다.
 *
 * **판 번호를 날짜로 둔다.** 약관을 고치면 다시 받아야 하는 날이 오는데, 그때 "언제
 * 동의했는가"만으로는 어느 판에 동의한 것인지 알 수 없다. 약관 제3조에서 불리한 변경은
 * 따로 동의를 받겠다고 적었으므로, 그 약속을 지킬 수단이 필요하다.
 *
 * 판 번호를 올리면 모두에게 동의를 다시 받게 된다. 글자 하나 고칠 때마다 올리지 않는다 -
 * 뜻이 바뀔 때만 올린다.
 */

/** 지금 받고 있는 약관의 판. docs/legal/terms.md의 시행일과 같아야 한다 */
export const TERMS_VERSION = '2026-12-18';

export interface TermsState {
  /** 동의한 판. 동의한 적이 없으면 null */
  readonly version: string | null;
  /** 동의한 시각. 동의한 적이 없으면 null */
  readonly acceptedAt: string | null;
}

export const TERMS_UNKNOWN: TermsState = { version: null, acceptedAt: null };

/**
 * 다시 받아야 하는가.
 *
 * 동의한 적이 없으면 받아야 한다. 판이 다르면 받아야 한다. **모르면 받지 않는다** -
 * 아직 서버에 물어보지 않았을 뿐인데 동의 화면을 띄우면, 이미 동의한 사람에게 켤 때마다
 * 보여 주는 꼴이 된다.
 */
export function needsTerms(state: TermsState | null, current = TERMS_VERSION): boolean {
  if (state === null) return false;
  return state.version !== current;
}

/** 글을 올릴 수 있는가. 서버도 같은 판단을 한다(0023 트리거) */
export function canPost(state: TermsState | null, current = TERMS_VERSION): boolean {
  return state !== null && state.version === current;
}
