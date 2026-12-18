/**
 * 올리기 전에 거른다 (FR-38).
 *
 * Apple 심사지침 1.2가 UGC 앱에 요구하는 네 가지 가운데 마지막 항목이다 - "부적절한
 * 자료가 앱에 올라오지 못하게 거르는 방법". 나머지 셋(신고, 차단, 연락처 공개)은 이미 있다.
 *
 * ## 무엇을 하지 않는가
 *
 * **글을 고치지 않는다.** 별표로 가리거나 지우지 않고, 올리기를 막고 왜 막혔는지 말한다.
 * 남의 글을 몰래 고치는 것은 그 자체로 무례하고, 가린 자리를 보고 무슨 말이었는지는 어차피
 * 읽힌다.
 *
 * **똑똑한 척하지 않는다.** 한국어 욕설 거르기는 애먼 말을 잡기로 악명이 높다. "시발점",
 * "보지 못한", "개발자", "병실" 같은 말이 걸리면 기도제목을 쓰려던 사람이 막힌다. 그것이
 * 바로 문제다. 그래서 **누가 봐도 욕인 말만 좁게 담고**, 걸릴 만한 멀쩡한 말을 먼저 빼낸다.
 *
 * 이 한 겹으로 다 막힌다고 보지 않는다. 띄어쓰기와 자모를 비틀면 빠져나간다. 빠져나간 것은
 * 신고가 받는다. 이것은 "거르는 방법이 있는가"에 답하는 첫 겹이지 마지막 겹이 아니다.
 */

/** 거를 말. 뜻이 갈리지 않는 것만 담는다 */
const BANNED: readonly string[] = [
  // 욕설
  '병신',
  '씨발',
  '시발년',
  '시발놈',
  '좆',
  '지랄',
  '썅',
  '개새끼',
  '새끼야',
  '닥쳐',
  '꺼져',
  // 비하와 혐오 - 사람을 가리켜 쓰는 말만
  '장애인새끼',
  '벙어리',
  '귀머거리',
  '앉은뱅이',
  '정신병자',
  'troll',
  'fuck',
  'bitch',
  'faggot',
  'retard',
];

/**
 * 걸릴 만한 멀쩡한 말. 거르기 전에 **먼저 빼낸다.**
 *
 * 빼내는 순서가 중요하다. "시발점"을 지운 뒤에 "시발"을 찾으면 "시발점에서 다시"는
 * 통과하고 "시발 짜증나"는 걸린다. 반대로 하면 둘 다 걸린다.
 */
const ALLOWED: readonly string[] = [
  '시발점',
  '시발역',
  '시발택시',
  '자살예방',
  '보지 못',
  '보지도',
  '보지만',
  '보지는',
  '보지말',
  '개발',
  '병실',
  '병신자',
  '새끼 고양이',
  '새끼손',
  '새끼발',
];

/**
 * 비틀어 쓴 것을 펴서 견준다.
 *
 * 띄어쓰기와 문장부호를 걷어내고, 같은 글자를 늘인 것을 한 글자로 줄인다.
 * "병 신", "병.신", "병신이이이"가 모두 같은 말이 된다.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .replace(/(.)\1+/gu, '$1');
}

/** 거르기 전에 멀쩡한 말을 빼낸 글 */
function withoutAllowed(text: string): string {
  let out = text.toLowerCase();
  for (const word of ALLOWED) {
    out = out.split(word).join(' ');
  }
  return out;
}

/** 걸린 말들. 같은 말은 한 번만 센다 */
export function findBanned(text: string): readonly string[] {
  if (text.trim() === '') return [];
  const probe = normalize(withoutAllowed(text));
  const hits: string[] = [];
  for (const word of BANNED) {
    const flat = normalize(word);
    if (flat !== '' && probe.includes(flat) && !hits.includes(word)) {
      hits.push(word);
    }
  }
  return hits;
}

/** 걸리는 말이 있는가 */
export function hasBanned(text: string): boolean {
  return findBanned(text).length > 0;
}

export interface CleanResult {
  /** 올려도 되는가 */
  readonly ok: boolean;
  /** 원문 그대로. 고치지 않는다 */
  readonly text: string;
  /** 걸린 말들. 화면에 그대로 보여 주지는 않는다 */
  readonly banned: readonly string[];
}

/** 올리기 전에 본다. 글은 건드리지 않는다 */
export function cleanOf(text: string): CleanResult {
  const banned = findBanned(text);
  return { ok: banned.length === 0, text, banned };
}
