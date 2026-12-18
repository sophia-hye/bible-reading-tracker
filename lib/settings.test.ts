// lib/settings.ts 단위 테스트 — AsyncStorage는 메모리로 모킹.

const store = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => store.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    store.set(k, v);
  }),
}));

import {
  adoptSettings,
  DEFAULT_SETTINGS,
  deviceLocale,
  goalFromSettings,
  goalToSettings,
  loadSettings,
  migrateSettings,
  saveSettings,
  settingsKey,
} from './settings';
import { GUEST_USER } from '../src/domain/userId';

const KEY = 'brt_settings';

beforeEach(() => {
  store.clear();
});

describe('기본 설정', () => {
  it('목표는 1년 성경 완독, 체크는 절 단위 — 0.9.x 동작을 유지한다', () => {
    expect(DEFAULT_SETTINGS.goalKind).toBe('whole');
    expect(DEFAULT_SETTINGS.goalDays).toBe(365);
    expect(DEFAULT_SETTINGS.checkUnit).toBe('verse');
  });
});

describe('goalFromSettings / goalToSettings', () => {
  it('왕복해도 같은 목표', () => {
    const goal = {
      kind: 'books' as const,
      preset: null,
      books: [19, 20],
      days: 60,
      startedOn: '2026-03-01',
    };
    const roundTrip = goalFromSettings({ ...DEFAULT_SETTINGS, ...goalToSettings(goal) });
    expect(roundTrip).toEqual(goal);
  });

  it('고른 책 배열을 복사해 담는다 — 원본과 엮이지 않는다', () => {
    const books = [1, 2];
    const patch = goalToSettings({
      kind: 'books',
      preset: null,
      books,
      days: 30,
      startedOn: '2026-03-01',
    });
    expect(patch.goalBooks).toEqual([1, 2]);
    expect(patch.goalBooks).not.toBe(books);
  });
});

describe('migrateSettings — 0.9.x 통독 계획을 목표로', () => {
  it('year-1은 성경 완독 365일', () => {
    const next = migrateSettings({ planId: 'year-1', locale: 'en' });
    expect(next.goalKind).toBe('whole');
    expect(next.goalDays).toBe(365);
    expect(next.locale).toBe('en');
  });

  it('nt-90은 신약 프리셋 90일', () => {
    const next = migrateSettings({ planId: 'nt-90' });
    expect(next.goalKind).toBe('preset');
    expect(next.goalPreset).toBe('nt');
    expect(next.goalDays).toBe(90);
  });

  it('psalms-30은 시편·잠언 30일', () => {
    const next = migrateSettings({ planId: 'psalms-30' });
    expect(next.goalPreset).toBe('psalms-proverbs');
    expect(next.goalDays).toBe(30);
  });

  it('custom은 고른 범위를 책 목록으로 펼친다', () => {
    const next = migrateSettings({
      planId: 'custom',
      customStartOrder: 40,
      customEndOrder: 43,
      customDays: 45,
    });
    expect(next.goalKind).toBe('books');
    expect(next.goalBooks).toEqual([40, 41, 42, 43]);
    expect(next.goalDays).toBe(45);
  });

  it('옛 계획 키는 남기지 않는다', () => {
    const next = migrateSettings({ planId: 'year-1', customStartOrder: 1 }) as unknown as Record<
      string,
      unknown
    >;
    expect(next.planId).toBeUndefined();
    expect(next.customStartOrder).toBeUndefined();
  });

  it('이미 목표가 있으면 그대로 둔다', () => {
    const next = migrateSettings({
      goalKind: 'preset',
      goalPreset: 'gospels',
      goalDays: 21,
      planId: 'year-1',
    });
    expect(next.goalPreset).toBe('gospels');
    expect(next.goalDays).toBe(21);
  });

  it('비어 있는 저장값도 기본 설정으로 채운다', () => {
    expect(migrateSettings({})).toEqual({ ...DEFAULT_SETTINGS });
  });
});

describe('migrateSettings — 깨진 저장값 검역', () => {
  it('날짜 형식이 아닌 시작일은 비운다 — NaN 진도를 막는다', () => {
    expect(migrateSettings({ goalKind: 'whole', goalStartedOn: 'yesterday' }).goalStartedOn).toBe(
      '',
    );
    expect(migrateSettings({ goalKind: 'whole', goalStartedOn: 12345 }).goalStartedOn).toBe('');
    expect(migrateSettings({ goalKind: 'whole', goalStartedOn: '2026-12-07' }).goalStartedOn).toBe(
      '2026-12-07',
    );
  });

  it('책 목록이 배열이 아니거나 범위를 벗어난 값은 걸러낸다', () => {
    expect(migrateSettings({ goalKind: 'books', goalBooks: 'nope' }).goalBooks).toEqual([]);
    expect(
      migrateSettings({ goalKind: 'books', goalBooks: [1, 0, 67, 2.5, 66, '3'] }).goalBooks,
    ).toEqual([1, 66]);
  });

  it('기간은 양의 정수로 맞춘다', () => {
    expect(migrateSettings({ goalKind: 'whole', goalDays: '90' }).goalDays).toBe(90);
    expect(migrateSettings({ goalKind: 'whole', goalDays: 0 }).goalDays).toBe(
      DEFAULT_SETTINGS.goalDays,
    );
    expect(migrateSettings({ goalKind: 'whole', goalDays: 'many' }).goalDays).toBe(
      DEFAULT_SETTINGS.goalDays,
    );
    expect(migrateSettings({ goalKind: 'whole', goalDays: 45.7 }).goalDays).toBe(45);
  });

  it('모르는 범위 종류와 체크 단위는 기본값으로 떨어진다', () => {
    const next = migrateSettings({ goalKind: 'everything', checkUnit: 'paragraph' });
    expect(next.goalKind).toBe('whole');
    expect(next.checkUnit).toBe('verse');
  });

  it('프리셋 아이디가 문자열이 아니면 비운다', () => {
    expect(migrateSettings({ goalKind: 'preset', goalPreset: 7 }).goalPreset).toBeNull();
  });

  it('읽기 순서를 아는 값만 받는다', () => {
    expect(migrateSettings({ goalKind: 'whole', order: 'genre' }).order).toBe('genre');
    expect(migrateSettings({ goalKind: 'whole', order: 'nt-first' }).order).toBe('nt-first');
    // 모르는 값·빠진 값은 정경 순서로 — 추천 경로가 비지 않게
    expect(migrateSettings({ goalKind: 'whole', order: 'topical' }).order).toBe('canonical');
    expect(migrateSettings({ goalKind: 'whole', order: 3 }).order).toBe('canonical');
    expect(migrateSettings({ goalKind: 'whole' }).order).toBe('canonical');
    expect(migrateSettings({ goalKind: 'whole', order: 'custom' }).order).toBe('custom');
  });

  it('사용자 지정 차례는 1..66 정수만, 중복 없이 적힌 순서대로', () => {
    expect(migrateSettings({ goalKind: 'whole', customOrder: [40, 1, 19] }).customOrder).toEqual([
      40, 1, 19,
    ]);
    expect(migrateSettings({ goalKind: 'whole', customOrder: [40, 40, 1] }).customOrder).toEqual([
      40, 1,
    ]);
    expect(
      migrateSettings({ goalKind: 'whole', customOrder: [0, 67, 1.5, '3', null, 5] }).customOrder,
    ).toEqual([5]);
    expect(migrateSettings({ goalKind: 'whole', customOrder: 'nope' }).customOrder).toEqual([]);
    expect(migrateSettings({ goalKind: 'whole' }).customOrder).toEqual([]);
  });
});

describe('loadSettings / saveSettings', () => {
  it('저장한 적 없으면 기본 설정 — 말만 기기를 따른다', async () => {
    // 처음 켠 사람에게 어느 말로 말을 걸지는 기기가 이미 안다
    await expect(loadSettings()).resolves.toEqual({ ...DEFAULT_SETTINGS, locale: deviceLocale() });
  });

  it('한 번이라도 저장한 뒤에는 저장된 말이 이긴다 — 기기를 다시 묻지 않는다', async () => {
    store.set(KEY, JSON.stringify({ ...DEFAULT_SETTINGS, locale: 'ko', onboardingDone: true }));
    await expect(loadSettings()).resolves.toMatchObject({ locale: 'ko' });
    store.set(KEY, JSON.stringify({ ...DEFAULT_SETTINGS, locale: 'en', onboardingDone: true }));
    await expect(loadSettings()).resolves.toMatchObject({ locale: 'en' });
  });

  it('0.9.x 저장값을 읽을 때 목표로 옮긴다', async () => {
    store.set(KEY, JSON.stringify({ planId: 'days-90', translation: 'KRV', onboardingDone: true }));
    const loaded = await loadSettings();
    expect(loaded.goalKind).toBe('whole');
    expect(loaded.goalDays).toBe(90);
    expect(loaded.onboardingDone).toBe(true);
  });

  it('깨진 JSON이면 기본 설정으로 버틴다', async () => {
    store.set(KEY, '{nope');
    await expect(loadSettings()).resolves.toEqual({ ...DEFAULT_SETTINGS });
  });

  it('부분 패치를 합쳐 저장한다', async () => {
    const saved = await saveSettings(GUEST_USER, { checkUnit: 'chapter' });
    expect(saved.checkUnit).toBe('chapter');
    expect(saved.goalDays).toBe(DEFAULT_SETTINGS.goalDays);
    await expect(loadSettings()).resolves.toEqual(saved);
  });
});

describe('계정마다 따로 두는 설정', () => {
  const A = 'user-a';
  const B = 'user-b';

  it('게스트는 예전 열쇠를 그대로 쓴다 — 쓰던 사람의 설정이 사라지지 않게', () => {
    expect(settingsKey(GUEST_USER)).toBe(KEY);
    expect(settingsKey(A)).toBe(`${KEY}:${A}`);
  });

  it('한 계정의 목표가 다른 계정으로 새지 않는다', async () => {
    await saveSettings(A, { goalKind: 'preset', goalPreset: 'pentateuch', goalDays: 60 });
    await saveSettings(B, { goalKind: 'preset', goalPreset: 'psalms-proverbs', goalDays: 90 });

    await expect(loadSettings(A)).resolves.toMatchObject({
      goalPreset: 'pentateuch',
      goalDays: 60,
    });
    await expect(loadSettings(B)).resolves.toMatchObject({
      goalPreset: 'psalms-proverbs',
      goalDays: 90,
    });
  });

  it('처음 로그인하는 계정은 쓰던 설정을 넘겨받는다 — 막 고른 목표를 잃지 않게', async () => {
    const current = {
      ...DEFAULT_SETTINGS,
      goalDays: 60,
      onboardingDone: true,
      locale: 'en' as const,
    };
    await expect(adoptSettings(A, current)).resolves.toEqual(current);
    await expect(loadSettings(A)).resolves.toEqual(current);
  });

  it('넘겨받은 뒤 기기 쪽은 비운다 — 다음 사람이 앞사람 목표를 물려받지 않게', async () => {
    const current = {
      ...DEFAULT_SETTINGS,
      goalDays: 60,
      onboardingDone: true,
      locale: 'en' as const,
    };
    store.set(KEY, JSON.stringify(current));
    await adoptSettings(A, current);

    const guest = await loadSettings(GUEST_USER);
    expect(guest.goalDays).toBe(DEFAULT_SETTINGS.goalDays);
    expect(guest.onboardingDone).toBe(false);
    // 말은 기기의 것이다 — 계정을 바꿨다고 앱 말이 바뀌면 안 된다
    expect(guest.locale).toBe('en');
  });

  it('이미 제 설정이 있는 계정은 그것이 이긴다 — 다시 로그인하면 그 목표가 돌아온다', async () => {
    await saveSettings(A, { goalDays: 90, onboardingDone: true });
    const current = { ...DEFAULT_SETTINGS, goalDays: 60, onboardingDone: true };
    await expect(adoptSettings(A, current)).resolves.toMatchObject({ goalDays: 90 });
  });

  it('게스트에게는 넘길 자리가 없다', async () => {
    const current = { ...DEFAULT_SETTINGS, goalDays: 60 };
    await expect(adoptSettings(GUEST_USER, current)).resolves.toEqual(current);
  });
});

describe('고친 시각 (동기화가 늦은 쪽을 가리는 근거)', () => {
  it('기본값은 빈 값 — 아직 한 번도 고치지 않았다는 뜻', () => {
    expect(DEFAULT_SETTINGS.updatedAt).toBe('');
  });

  it('저장하면 시각이 찍힌다', async () => {
    const before = new Date().toISOString();
    const saved = await saveSettings('u1', { goalDays: 90 });
    expect(saved.updatedAt >= before).toBe(true);
  });

  it('시각을 함께 넘기면 그 값이 이긴다 — 서버에서 받은 설정을 적을 때', async () => {
    const at = '2026-12-17T00:00:00.000Z';
    const saved = await saveSettings('u1', { goalDays: 90, updatedAt: at });
    expect(saved.updatedAt).toBe(at);
  });

  it('다시 읽어도 시각이 남는다', async () => {
    const at = '2026-12-17T00:00:00.000Z';
    await saveSettings('u1', { goalDays: 90, updatedAt: at });
    expect((await loadSettings('u1')).updatedAt).toBe(at);
  });

  it('저장된 시각이 문자열이 아니면 빈 값으로 — 깨진 값이 비교를 망치면 안 된다', () => {
    expect(migrateSettings({ updatedAt: 12345 }).updatedAt).toBe('');
  });

  it('계정으로 옮겨도 시각이 따라간다 — 온보딩에서 정한 것이 방금 일이어야 한다', async () => {
    const at = '2026-12-17T00:00:00.000Z';
    const current = { ...DEFAULT_SETTINGS, goalDays: 60, updatedAt: at };
    const adopted = await adoptSettings('u1', current);
    expect(adopted.updatedAt).toBe(at);
    expect((await loadSettings('u1')).updatedAt).toBe(at);
  });
});
