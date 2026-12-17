// 한국어 조사 고르기. 지금은 목적격(을/를)만 쓴다.
//
// 문구를 `${이름}을`처럼 붙여 쓰면 받침 없는 말에서 "광고을"이 된다. 사용자에게 보이는
// 글자이므로 끝 글자를 보고 고른다.

/** 한글 음절의 코드 범위 */
const SYLLABLE_FIRST = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
/** 한 글자는 초성 19 × 중성 21 × 종성 28 로 배열돼 있다 */
const FINAL_COUNT = 28;

/**
 * 목적격 조사. 받침이 있으면 '을', 없으면 '를'.
 * 끝 글자가 한글 음절이 아니면 읽는 방식을 알 수 없으므로 '를'로 둔다.
 */
export function objectParticle(word: string): '을' | '를' {
  const last = word.at(-1);
  if (last === undefined) return '를';

  const code = last.codePointAt(0);
  if (code === undefined || code < SYLLABLE_FIRST || code > SYLLABLE_LAST) return '를';

  const hasFinal = (code - SYLLABLE_FIRST) % FINAL_COUNT !== 0;
  return hasFinal ? '을' : '를';
}
