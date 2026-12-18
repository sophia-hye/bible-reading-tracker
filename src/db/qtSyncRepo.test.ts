import { SqliteDriver } from './driver';
import { deleteQtEntry, getQtEntry, saveQtEntry, setQtShared } from './qtRepo';
import { getDirtyQtEntries, markQtEntriesSynced, mergeRemoteQtEntry } from './qtSyncRepo';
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

const write = (qtOn: string, body: string, now = `${qtOn}T01:00:00.000Z`) =>
  saveQtEntry(driver, { userId: ME, qtOn, verseRef: '시편 23:1', body, now });

describe('getDirtyQtEntries', () => {
  it('쓴 글은 올릴 것으로 잡힌다', () => {
    write('2026-12-17', '오늘의 묵상');
    const dirty = getDirtyQtEntries(driver, ME);
    expect(dirty).toHaveLength(1);
    expect(dirty[0]?.row).toEqual({
      userId: ME,
      qtOn: '2026-12-17',
      verseRef: '시편 23:1',
      title: '',
      summary: '',
      question: '',
      body: '오늘의 묵상',
      application: '',
      prayer: '',
      sharedGroupId: '',
      deleted: false,
      updatedAt: '2026-12-17T01:00:00.000Z',
    });
  });

  it('지운 글도 올린다 — 지운 사실이 다른 기기에 가야 한다', () => {
    write('2026-12-17', '지울 글');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-18T00:00:00.000Z' });
    const dirty = getDirtyQtEntries(driver, ME);
    expect(dirty).toHaveLength(1);
    expect(dirty[0]?.row.deleted).toBe(true);
    expect(dirty[0]?.row.body).toBe('');
  });

  it('나눈 표시도 올린다 — 다른 기기가 두 번 올리면 안 된다', () => {
    write('2026-12-17', '나눌 글');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    setQtShared(driver, {
      userId: ME,
      qtOn: '2026-12-17',
      groupId: 'group-1',
      now: '2026-12-17T03:00:00.000Z',
    });
    expect(getDirtyQtEntries(driver, ME)[0]?.row.sharedGroupId).toBe('group-1');
  });

  it('남의 글은 잡지 않는다', () => {
    saveQtEntry(driver, {
      userId: 'someone-else',
      qtOn: '2026-12-17',
      verseRef: '',
      body: '남의 글',
      now: '2026-12-17T01:00:00.000Z',
    });
    expect(getDirtyQtEntries(driver, ME)).toEqual([]);
  });
});

describe('markQtEntriesSynced', () => {
  it('보낸 판이 그대로인 행만 깨끗해진다', () => {
    write('2026-12-17', '처음');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    expect(getDirtyQtEntries(driver, ME)).toEqual([]);
  });

  it('보내는 사이에 고쳤으면 그 변경은 아직 안 올라갔다', () => {
    write('2026-12-17', '처음');
    write('2026-12-17', '보내는 중에 고침', '2026-12-17T02:00:00.000Z');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    expect(getDirtyQtEntries(driver, ME)).toHaveLength(1);
  });
});

describe('mergeRemoteQtEntry', () => {
  const remote = (over: Partial<Parameters<typeof mergeRemoteQtEntry>[1]> = {}) => ({
    userId: ME,
    qtOn: '2026-12-17',
    verseRef: '요한복음 3:16',
    title: '',
    summary: '',
    question: '',
    body: '서버에서 온 글',
    application: '',
    prayer: '',
    sharedGroupId: '',
    deleted: false,
    updatedAt: '2026-12-17T05:00:00.000Z',
    ...over,
  });

  it('로컬에 없으면 넣는다', () => {
    expect(mergeRemoteQtEntry(driver, remote())).toBe('inserted');
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('서버에서 온 글');
  });

  it('아직 못 보낸 로컬 변경은 덮지 않는다', () => {
    write('2026-12-17', '내가 쓴 글');
    expect(mergeRemoteQtEntry(driver, remote())).toBe('skipped');
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('내가 쓴 글');
  });

  it('서버가 더 최신이면 적용한다', () => {
    write('2026-12-17', '옛 글');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    expect(mergeRemoteQtEntry(driver, remote())).toBe('updated');
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('서버에서 온 글');
  });

  it('서버가 더 낡았으면 두고 본다', () => {
    write('2026-12-17', '새 글', '2026-12-17T09:00:00.000Z');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T09:00:00.000Z' },
    ]);
    expect(mergeRemoteQtEntry(driver, remote())).toBe('skipped');
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('새 글');
  });

  it('지운 글이 서버에서 오면 로컬에서도 사라진다', () => {
    write('2026-12-17', '지워질 글');
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T01:00:00.000Z' },
    ]);
    mergeRemoteQtEntry(driver, remote({ deleted: true, body: '' }));
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
  });

  it('시각이 같으면 글이 있는 쪽이 이긴다 — 사람이 쓴 글을 잃는 쪽이 더 아프다', () => {
    write('2026-12-17', '지워질 글');
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-17T05:00:00.000Z' });
    markQtEntriesSynced(driver, [
      { id: `${ME}:2026-12-17`, updatedAt: '2026-12-17T05:00:00.000Z' },
    ]);
    expect(mergeRemoteQtEntry(driver, remote())).toBe('updated');
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toBe('서버에서 온 글');
  });

  it('서버 글도 로컬 규칙으로 다시 다듬는다 — 상한이 로컬에만 있으면 안 된다', () => {
    mergeRemoteQtEntry(driver, remote({ body: 'ㄱ'.repeat(6000) }));
    expect(getQtEntry(driver, ME, '2026-12-17')?.body).toHaveLength(5000);
  });

  it('달력에 없는 날짜는 받지 않는다', () => {
    expect(mergeRemoteQtEntry(driver, remote({ qtOn: '2026-02-30' }))).toBe('skipped');
  });
});

describe('mergeRemoteQtEntry — 일곱 칸', () => {
  let driver: SqliteDriver & { close(): void };

  beforeEach(() => {
    driver = createNodeSqliteDriver();
    initSchema(driver);
  });

  afterEach(() => driver.close());

  const six = {
    userId: ME,
    qtOn: '2026-12-17',
    verseRef: '시편 23:1',
    title: '나의 목자',
    summary: '다윗의 고백',
    question: '나는 무엇을 부족하다 여기나',
    body: '부족함이 없다',
    application: '불평을 세지 않기',
    prayer: '이끌어 주세요',
    sharedGroupId: '',
    deleted: false,
    updatedAt: '2026-12-17T05:00:00.000Z',
  };

  it('일곱 칸을 모두 받는다', () => {
    expect(mergeRemoteQtEntry(driver, six)).toBe('inserted');
    expect(getQtEntry(driver, ME, '2026-12-17')).toMatchObject({
      verseRef: '시편 23:1',
      title: '나의 목자',
      summary: '다윗의 고백',
      question: '나는 무엇을 부족하다 여기나',
      body: '부족함이 없다',
      application: '불평을 세지 않기',
      prayer: '이끌어 주세요',
    });
  });

  it('질문이 없는 옛 서버 행도 받는다 — 0019 전에 올라간 글', () => {
    // 0019 전 서버 행에는 question 칸이 없다 - 포트가 빈 값으로 채워 넘긴다
    expect(mergeRemoteQtEntry(driver, { ...six, question: '', qtOn: '2026-12-15' })).toBe(
      'inserted',
    );
    expect(getQtEntry(driver, ME, '2026-12-15')).toMatchObject({
      question: '',
      body: '부족함이 없다',
    });
  });

  it('네 칸이 없는 옛 서버 행도 받는다 — 0018 전에 올라간 글', () => {
    const old = {
      userId: ME,
      qtOn: '2026-12-16',
      verseRef: '시편 1:1',
      body: '네 칸이 없던 시절',
      sharedGroupId: '',
      deleted: false,
      updatedAt: '2026-12-16T05:00:00.000Z',
    } as unknown as Parameters<typeof mergeRemoteQtEntry>[1];
    expect(mergeRemoteQtEntry(driver, old)).toBe('inserted');
    expect(getQtEntry(driver, ME, '2026-12-16')).toMatchObject({
      body: '네 칸이 없던 시절',
      title: '',
      prayer: '',
    });
  });

  it('일곱 칸이 모두 빈 행은 지운 것으로 본다', () => {
    mergeRemoteQtEntry(driver, six);
    expect(
      mergeRemoteQtEntry(driver, {
        ...six,
        verseRef: '',
        title: '',
        summary: '',
        question: '',
        body: '',
        application: '',
        prayer: '',
        updatedAt: '2026-12-17T06:00:00.000Z',
      }),
    ).toBe('updated');
    expect(getQtEntry(driver, ME, '2026-12-17')).toBeNull();
  });

  it('지운 글은 일곱 칸을 모두 버리고 올린다', () => {
    mergeRemoteQtEntry(driver, six);
    deleteQtEntry(driver, { userId: ME, qtOn: '2026-12-17', now: '2026-12-17T07:00:00.000Z' });
    const dirty = getDirtyQtEntries(driver, ME);
    expect(dirty).toHaveLength(1);
    expect(dirty[0]!.row).toMatchObject({
      deleted: true,
      verseRef: '',
      title: '',
      summary: '',
      body: '',
      application: '',
      prayer: '',
    });
  });
});
