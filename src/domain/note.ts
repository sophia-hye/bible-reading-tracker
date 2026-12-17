// 장별 메모와 절 하이라이트의 규칙 — 순수 함수 (Domain). FR-22.
//
// 메모·하이라이트는 읽음 기록과 달리 **역본과 회차를 가리지 않는다**.
// 읽음은 "개역한글로 읽었다"가 사실이지만, 메모는 그 장을 두고 사용자가 적은 생각이고
// 하이라이트는 그 구절 자체에 그은 줄이다. 역본을 바꿨다고 사라지면 글을 잃은 것으로
// 읽히고(FR-01c가 막으려던 것과 같은 불만), 2독을 시작했다고 1독의 메모가 없어지면
// 통독을 반복하는 사용자에게 가장 아까운 것을 지우는 셈이다.

/** 하이라이트 색 — 저장값을 그대로 스타일에 넣지 않도록 팔레트로 가둔다 */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'] as const;

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/**
 * 메모 한 편의 길이 상한.
 *
 * 2000자로 둔 이유: 한 장에 대한 묵상 메모는 길어도 이 정도에서 끝난다. 상한이 없으면
 * 붙여넣기 한 번으로 수십만 자가 들어와 동기화 payload와 목록 렌더를 모두 무너뜨린다.
 */
export const NOTE_MAX_LENGTH = 2000;

/**
 * 저장할 메모 본문. 빈 메모는 null — 호출부는 그것을 "삭제"로 읽는다.
 *
 * 줄바꿈은 지키고 양끝 공백만 덜어낸다(여러 줄로 적는 글이다). 길면 **자른다** —
 * 거부하면 사용자가 쓴 글을 통째로 잃는다.
 */
export function normalizeNoteBody(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  // NUL은 SQLite 텍스트에 섞이면 그 뒤가 잘린다 — 조용히 글을 삼키는 경로다
  const cleaned = raw.replace(/\u0000/g, '').trim();
  if (cleaned.length === 0) return null;
  return cleaned.length > NOTE_MAX_LENGTH ? cleaned.slice(0, NOTE_MAX_LENGTH) : cleaned;
}

/** 목록에 한 줄로 보여 줄 미리보기 — 줄바꿈을 공백으로 눕힌다 */
export function noteExcerpt(body: string, max: number): string {
  if (typeof body !== 'string') return '';
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export function isHighlightColor(value: unknown): value is HighlightColor {
  return typeof value === 'string' && (HIGHLIGHT_COLORS as readonly string[]).includes(value);
}
