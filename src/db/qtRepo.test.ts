import { SqliteDriver } from './driver';
import { deleteQtEntry, getQtEntry, listQtEntries, saveQtEntry, setQtShared } from './qtRepo';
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

const ME = 'user-1';

describe('saveQtEntry / getQtEntry', () => {
  it('쓴 글을 그대로 돌려준다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      body: '여호와는 나의 목자시니',
      now: '2026-12-17T01:00:00.000Z',
    });
    const got = getQtEntry(driver, ME, '2026-12-17');
    expect(got).toEqual({
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      title: '',
      summary: '',
      question: '',
      body: '여호와는 나의 목자시니',
      application: '',
      prayer: '',
      sharedGroupId: '',
      updatedAt: '2026-12-17T01:00:00.000Z',
    });
  });

  it('없는 날은 null이다', () => {
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
  });

  it('달력에 없는 날짜는 저장하지 않는다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-02-30',
      verseRef: '',
      body: '있을 수 없는 날',
      now: '2026-12-17T01:00:00.000Z',
    });
    expect(listQtEntries(driver, ME)).toEqual([]);
  });

  it('같은 날 다시 쓰면 덮어쓴다 — 하루에 한 편이다', () => {
    const base = { userId: ME, qtOn: '2026-12-17', verseRef: '' };
    saveQtEntry(driver, { ...base, body: '처음', now: '2026-12-17T01:00:00.000Z' });
    saveQtEntry(driver, { ...base, body: '고쳐 씀', now: '2026-12-17T02:00:00.000Z' });
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('고쳐 씀');
    expect(listQtEntries(driver, ME)).toHaveLength(1);
  });

  it('여섯 칸이 모두 비면 저장하지 않는다 — 지운 것과 같다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '  ',
      body: '   ',
      now: '2026-12-17T01:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
  });

  it('구절만 적어 두고 나가도 남는다 — 저녁에 이어 쓰려던 글을 지우지 않는다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      body: '',
      now: '2026-12-17T01:00:00.000Z',
    });
    const got = getQtEntry(driver, ME, '2026-12-17');
    expect(got?.verseRef).toBe('시편 23:1');
    expect(got?.body).toBe('');
  });

  it('일곱 칸을 모두 쓰고 모두 돌려받는다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      title: '나의 목자',
      summary: '다윗이 하나님을 목자로 고백한다',
      question: '나는 무엇을 부족하다 여기고 있나',
      body: '부족함이 없다는 말이 오늘 걸렸다',
      application: '오늘은 불평을 세지 않기로 한다',
      prayer: '목자 되신 주님, 오늘도 이끌어 주세요',
      now: '2026-12-17T01:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')).toMatchObject({
      verseRef: '시편 23:1',
      title: '나의 목자',
      summary: '다윗이 하나님을 목자로 고백한다',
      question: '나는 무엇을 부족하다 여기고 있나',
      body: '부족함이 없다는 말이 오늘 걸렸다',
      application: '오늘은 불평을 세지 않기로 한다',
      prayer: '목자 되신 주님, 오늘도 이끌어 주세요',
    });
  });

  it('질문만 적어 두고 나가도 남는다 — 묵상은 저녁에 이어 쓴다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-18',
      question: '나는 무엇을 붙들고 있나?',
      now: '2026-12-18T01:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-18')).toMatchObject({
      question: '나는 무엇을 붙들고 있나?',
      body: '',
    });
  });

  it('남의 글은 보이지 않는다', () => {
    saveQtEntry(driver, {
      userId: 'someone-else',
      qtOn: '2026-12-17',
      verseRef: '',
      body: '남의 글',
      now: '2026-12-17T01:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
    expect(listQtEntries(driver, ME)).toEqual([]);
  });
});

describe('listQtEntries', () => {
  const write = (qtOn: string, body: string) =>
    saveQtEntry(driver, { userId: ME, qtOn, verseRef: '', body, now: `${qtOn}T01:00:00.000Z` });

  it('최근 날짜가 앞에 온다', () => {
    write('2026-12-01', '하나');
    write('2026-12-17', '둘');
    write('2026-12-09', '셋');
    expect(listQtEntries(driver, ME).map((e) => e.qtOn)).toEqual([
      '2026-12-17',
      '2026-12-09',
      '2026-12-01',
    ]);
  });

  it('지운 글은 빠진다', () => {
    write('2026-12-17', '지울 글');
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-18T00:00:00.000Z' });
    expect(listQtEntries(driver, ME)).toEqual([]);
  });
});

describe('deleteQtEntry', () => {
  it('지우면 글은 버리고 지운 사실만 남긴다 — 기기를 넘겨준 뒤에도 읽히면 안 된다', () => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      body: '남아 있으면 안 되는 글',
      now: '2026-12-17T01:00:00.000Z',
    });
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-18T00:00:00.000Z' });
    const raw = driver.get<{ body: string; verse_ref: string; deleted: number; dirty: number }>(
      'SELECT body, verse_ref, deleted, dirty FROM qt_entry WHERE user_id = ? AND qt_on = ?',
      [ME, '2026-12-17'],
    );
    expect(raw).toEqual({ body: '', verse_ref: '', deleted: 1, dirty: 1 });
  });

  it('없는 글을 지워도 터지지 않는다', () => {
    expect(() =>
      deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-18T00:00:00.000Z' }),
    ).not.toThrow();
  });
});

describe('setQtShared', () => {
  beforeEach(() => {
    saveQtEntry(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '',
      body: '나눌 글',
      now: '2026-12-17T01:00:00.000Z',
    });
  });

  it('나눈 그룹을 적어 둔다', () => {
    setQtShared(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      groupId: 'group-1',
      now: '2026-12-17T03:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')?.sharedGroupId).toBe('group-1');
  });

  it('나눴다고 글이 바뀌지는 않는다', () => {
    setQtShared(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      groupId: 'group-1',
      now: '2026-12-17T03:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('나눌 글');
  });

  it('지운 글에는 나눈 표시를 붙이지 않는다', () => {
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-18T00:00:00.000Z' });
    setQtShared(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      groupId: 'group-1',
      now: '2026-12-18T01:00:00.000Z',
    });
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
  });
});
