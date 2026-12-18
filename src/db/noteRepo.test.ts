import { SqliteDriver } from './driver';
import {
  chapterNoteKey,
  WHOLE_CHAPTER,
  getChapterHighlights,
  getChapterNote,
  getChapterNotes,
  listChapterNotes,
  setChapterNote,
  setVerseHighlight,
} from './noteRepo';
import { initSchema } from './schema';
import { createNodeSqliteDriver } from './testing/nodeSqliteDriver';

let driver: SqliteDriver & { close(): void };

beforeEach(() => {
  driver = createNodeSqliteDriver();
  initSchema(driver);
});

afterEach(() => {
  driver.close();
});

const U = 'user-1';
const at = (n: number) => `2026-12-0${n}T00:00:00.000Z`;
const ref = (bookOrder: number, chapter: number, verse = WHOLE_CHAPTER) => ({
  userId: U,
  bookOrder,
  chapter,
  verse,
});

describe('setChapterNote', () => {
  it('writes a note and reads it back', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '태초에', now: at(1) });
    expect(getChapterNote(driver, ref(1, 1))).toBe('태초에');
  });

  it('keeps one row per chapter — 같은 장을 두 번 적으면 덮어쓴다', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '처음', now: at(1) });
    setChapterNote(driver, { ...ref(1, 1), body: '고쳐 적음', now: at(2) });
    expect(getChapterNote(driver, ref(1, 1))).toBe('고쳐 적음');
    expect(listChapterNotes(driver, U)).toHaveLength(1);
  });

  it('treats a blank body as deletion (soft-delete)', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '적었다', now: at(1) });
    setChapterNote(driver, { ...ref(1, 1), body: '   ', now: at(2) });
    expect(getChapterNote(driver, ref(1, 1))).toBeNull();
    expect(listChapterNotes(driver, U)).toHaveLength(0);
  });

  it('can write again after deleting — 지운 자리에 다시 적힌다', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '적었다', now: at(1) });
    setChapterNote(driver, { ...ref(1, 1), body: '', now: at(2) });
    setChapterNote(driver, { ...ref(1, 1), body: '다시', now: at(3) });
    expect(getChapterNote(driver, ref(1, 1))).toBe('다시');
  });

  it('cuts an overlong body instead of failing', () => {
    setChapterNote(driver, { ...ref(1, 1), body: 'ㄱ'.repeat(5000), now: at(1) });
    expect(getChapterNote(driver, ref(1, 1))!.length).toBe(2000);
  });

  it('does not leak another user’s note', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '내 메모', now: at(1) });
    expect(
      getChapterNote(driver, { userId: 'other', bookOrder: 1, chapter: 1, verse: 0 }),
    ).toBeNull();
  });

  it('is not scoped to a version or a cycle — 역본을 바꿔도 같은 메모를 본다', () => {
    // 메모는 그 장을 두고 적은 생각이다. 키에 역본·회차가 없다는 것을 표로 고정한다.
    setChapterNote(driver, { ...ref(1, 1), body: '그대로', now: at(1) });
    const row = driver.get<{ id: string }>('SELECT id FROM chapter_note LIMIT 1');
    expect(row!.id).toBe(chapterNoteKey(U, 1, 1, WHOLE_CHAPTER));
    expect(row!.id).not.toContain('KRV');
  });

  it('marks the row dirty so a later sync can pick it up', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '적었다', now: at(1) });
    const row = driver.get<{ dirty: number }>('SELECT dirty FROM chapter_note LIMIT 1');
    expect(row!.dirty).toBe(1);
  });
});

describe('listChapterNotes', () => {
  it('returns notes in reading order (book, then chapter)', () => {
    setChapterNote(driver, { ...ref(40, 5), body: '마태', now: at(1) });
    setChapterNote(driver, { ...ref(1, 12), body: '창세기 12', now: at(2) });
    setChapterNote(driver, { ...ref(1, 3), body: '창세기 3', now: at(3) });
    expect(listChapterNotes(driver, U).map((n) => [n.bookOrder, n.chapter])).toEqual([
      [1, 3],
      [1, 12],
      [40, 5],
    ]);
  });

  it('leaves out deleted notes', () => {
    setChapterNote(driver, { ...ref(1, 1), body: '남는다', now: at(1) });
    setChapterNote(driver, { ...ref(1, 2), body: '지운다', now: at(1) });
    setChapterNote(driver, { ...ref(1, 2), body: '', now: at(2) });
    expect(listChapterNotes(driver, U).map((n) => n.chapter)).toEqual([1]);
  });
});

describe('setVerseHighlight', () => {
  it('writes and reads a highlight', () => {
    setVerseHighlight(driver, { ...ref(43, 3), verse: 16, color: 'yellow', now: at(1) });
    expect(getChapterHighlights(driver, ref(43, 3))).toEqual({ 16: 'yellow' });
  });

  it('changes the color in place', () => {
    setVerseHighlight(driver, { ...ref(43, 3), verse: 16, color: 'yellow', now: at(1) });
    setVerseHighlight(driver, { ...ref(43, 3), verse: 16, color: 'blue', now: at(2) });
    expect(getChapterHighlights(driver, ref(43, 3))).toEqual({ 16: 'blue' });
  });

  it('removes the highlight when the color is null', () => {
    setVerseHighlight(driver, { ...ref(43, 3), verse: 16, color: 'yellow', now: at(1) });
    setVerseHighlight(driver, { ...ref(43, 3), verse: 16, color: null, now: at(2) });
    expect(getChapterHighlights(driver, ref(43, 3))).toEqual({});
  });

  it('refuses a color outside the palette — 저장값이 그대로 스타일로 가지 않게', () => {
    setVerseHighlight(driver, {
      ...ref(43, 3),
      verse: 16,
      color: 'red' as never,
      now: at(1),
    });
    expect(getChapterHighlights(driver, ref(43, 3))).toEqual({});
  });

  it('holds several verses of one chapter', () => {
    setVerseHighlight(driver, { ...ref(19, 23), verse: 1, color: 'green', now: at(1) });
    setVerseHighlight(driver, { ...ref(19, 23), verse: 4, color: 'pink', now: at(1) });
    expect(getChapterHighlights(driver, ref(19, 23))).toEqual({ 1: 'green', 4: 'pink' });
  });

  it('keeps chapters apart', () => {
    setVerseHighlight(driver, { ...ref(19, 23), verse: 1, color: 'green', now: at(1) });
    expect(getChapterHighlights(driver, ref(19, 24))).toEqual({});
  });

  it('drops a color the database somehow holds outside the palette', () => {
    // 동기화·수동 수정으로 팔레트 밖 값이 들어온 DB에서도 화면이 깨지지 않아야 한다
    driver.run(
      `INSERT INTO verse_highlight (id, user_id, book_order, chapter, verse, color, updated_at, deleted, dirty)
       VALUES ('x', ?, 43, 3, 16, 'rgba(0,0,0,0)', ?, 0, 0)`,
      [U, at(1)],
    );
    expect(getChapterHighlights(driver, ref(43, 3))).toEqual({});
  });
});

describe('절 메모 (FR-65)', () => {
  it('같은 장의 다른 절은 서로 덮지 않는다', () => {
    setChapterNote(driver, { ...ref(19, 1, 3), body: '3절 생각', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1, 5), body: '5절 생각', now: at(1) });
    expect(getChapterNote(driver, ref(19, 1, 3))).toBe('3절 생각');
    expect(getChapterNote(driver, ref(19, 1, 5))).toBe('5절 생각');
  });

  it('장 전체 메모와 절 메모가 같이 있을 수 있다', () => {
    setChapterNote(driver, { ...ref(19, 1), body: '이 편 전체', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1, 3), body: '3절만', now: at(1) });
    expect(getChapterNote(driver, ref(19, 1))).toBe('이 편 전체');
    expect(getChapterNote(driver, ref(19, 1, 3))).toBe('3절만');
  });

  it('getChapterNotes는 그 장의 메모를 절 번호로 모아 준다', () => {
    setChapterNote(driver, { ...ref(19, 1), body: '전체', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1, 3), body: '3절', now: at(1) });
    setChapterNote(driver, { ...ref(19, 2, 1), body: '다른 장', now: at(1) });
    expect(getChapterNotes(driver, { userId: U, bookOrder: 19, chapter: 1 })).toEqual({
      0: '전체',
      3: '3절',
    });
  });

  it('지운 절 메모는 모으지 않는다', () => {
    setChapterNote(driver, { ...ref(19, 1, 3), body: '적었다', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1, 3), body: '', now: at(2) });
    expect(getChapterNotes(driver, { userId: U, bookOrder: 19, chapter: 1 })).toEqual({});
  });

  it('목록은 절 순서까지 차례대로 준다', () => {
    setChapterNote(driver, { ...ref(19, 1, 5), body: '5절', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1), body: '전체', now: at(1) });
    setChapterNote(driver, { ...ref(19, 1, 3), body: '3절', now: at(1) });
    expect(listChapterNotes(driver, U).map((n) => n.verse)).toEqual([0, 3, 5]);
  });
});
