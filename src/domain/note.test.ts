import {
  HIGHLIGHT_COLORS,
  NOTE_MAX_LENGTH,
  isHighlightColor,
  noteExcerpt,
  normalizeNoteBody,
} from './note';

describe('normalizeNoteBody', () => {
  it('keeps what the user wrote, trimmed at the ends', () => {
    expect(normalizeNoteBody('  은혜로운 장이다  ')).toBe('은혜로운 장이다');
  });

  it('keeps line breaks — 메모는 여러 줄로 적는다', () => {
    expect(normalizeNoteBody('첫 줄\n\n둘째 줄')).toBe('첫 줄\n\n둘째 줄');
  });

  it('treats blank input as "no note" so saving an empty box deletes it', () => {
    expect(normalizeNoteBody('')).toBeNull();
    expect(normalizeNoteBody('   ')).toBeNull();
    expect(normalizeNoteBody('\n\t ')).toBeNull();
  });

  it('refuses a body that is not a string — 저장값이 깨져 들어오는 경로', () => {
    expect(normalizeNoteBody(undefined as unknown as string)).toBeNull();
    expect(normalizeNoteBody(42 as unknown as string)).toBeNull();
  });

  it('cuts an overlong body instead of rejecting it', () => {
    // 길다고 저장을 거부하면 사용자가 쓴 글을 통째로 잃는다 — 자르고 남긴다
    const long = 'ㄱ'.repeat(NOTE_MAX_LENGTH + 500);
    const saved = normalizeNoteBody(long);
    expect(saved).not.toBeNull();
    expect(saved!.length).toBe(NOTE_MAX_LENGTH);
  });

  it('strips NUL bytes — SQLite 텍스트에 섞이면 뒷부분이 잘린다', () => {
    expect(normalizeNoteBody('앞\u0000뒤')).toBe('앞뒤');
  });
});

describe('noteExcerpt', () => {
  it('collapses line breaks for a one-line preview', () => {
    expect(noteExcerpt('첫 줄\n둘째 줄', 20)).toBe('첫 줄 둘째 줄');
  });

  it('adds an ellipsis only when it actually cut', () => {
    expect(noteExcerpt('짧다', 10)).toBe('짧다');
    expect(noteExcerpt('가나다라마바사', 4)).toBe('가나다라…');
  });

  it('survives an empty note', () => {
    expect(noteExcerpt('', 10)).toBe('');
  });
});

describe('isHighlightColor', () => {
  it('accepts the palette', () => {
    for (const color of HIGHLIGHT_COLORS) expect(isHighlightColor(color)).toBe(true);
  });

  it('rejects anything else — 저장값을 그대로 스타일에 넣지 않는다', () => {
    expect(isHighlightColor('red')).toBe(false);
    expect(isHighlightColor('')).toBe(false);
    expect(isHighlightColor(null)).toBe(false);
    expect(isHighlightColor('#FF0000')).toBe(false);
  });
});
