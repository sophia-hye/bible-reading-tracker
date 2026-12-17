// 설정 동기화의 병합 규칙. 기기를 바꿔도 목표가 따라오되, 기기의 것은 기기에 남아야 한다.

import { DEFAULT_SETTINGS, type AppSettings } from './settings';
import {
  SYNCED_FIELDS,
  mergeSettings,
  syncedPart,
  type RemoteUserSettings,
} from './settingsSync';

function local(patch: Partial<AppSettings> = {}): AppSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

function remote(
  settings: Record<string, unknown>,
  updatedAt: string,
): RemoteUserSettings {
  return { userId: 'u1', settings, updatedAt };
}

describe('syncedPart', () => {
  it('계정을 따라다니는 값만 추린다', () => {
    const part = syncedPart(local({ goalDays: 90, translation: 'WEB' }));
    expect(part.goalDays).toBe(90);
    expect(part.translation).toBe('WEB');
  });

  it('기기의 것은 빼놓는다 - 새 폰의 말·온보딩·캐시 버전을 옛 폰이 정하면 안 된다', () => {
    const part = syncedPart(local()) as Record<string, unknown>;
    for (const key of ['locale', 'onboardingDone', 'verseCacheVersion', 'updatedAt']) {
      expect(part).not.toHaveProperty(key);
    }
  });

  it('고른 책 목록은 복사본이다 - 올리는 값이 나중에 설정과 함께 변하면 안 된다', () => {
    const settings = local({ goalBooks: [1, 2] });
    const part = syncedPart(settings);
    settings.goalBooks.push(3);
    expect(part.goalBooks).toEqual([1, 2]);
  });
});

describe('mergeSettings - 서버에 아무것도 없을 때', () => {
  it('이 기기에서 설정을 정한 적이 있으면 올린다', () => {
    const result = mergeSettings(local({ updatedAt: '2026-12-17T00:00:00.000Z' }), null);
    expect(result).toEqual({ patch: null, push: true });
  });

  it('한 번도 정한 적이 없으면 올리지 않는다 - 기본값으로 계정을 덮지 않는다', () => {
    expect(mergeSettings(local({ updatedAt: '' }), null)).toEqual({ patch: null, push: false });
  });
});

describe('mergeSettings - 늦게 고친 쪽이 이긴다', () => {
  it('서버가 더 늦으면 서버 값을 받는다', () => {
    const result = mergeSettings(
      local({ goalDays: 365, updatedAt: '2026-12-01T00:00:00.000Z' }),
      remote({ goalDays: 90, translation: 'WEB' }, '2026-12-17T00:00:00.000Z'),
    );
    expect(result.push).toBe(false);
    expect(result.patch?.goalDays).toBe(90);
    expect(result.patch?.translation).toBe('WEB');
  });

  it('받은 설정에는 서버 시각을 함께 적는다 - 다음 동기화가 또 받지 않도록', () => {
    const result = mergeSettings(
      local({ updatedAt: '2026-12-01T00:00:00.000Z' }),
      remote({ goalDays: 90 }, '2026-12-17T00:00:00.000Z'),
    );
    expect(result.patch?.updatedAt).toBe('2026-12-17T00:00:00.000Z');
  });

  it('서버가 더 늦어도 기기의 것은 건드리지 않는다', () => {
    const result = mergeSettings(
      local({ locale: 'en', onboardingDone: true, updatedAt: '2026-12-01T00:00:00.000Z' }),
      remote({ locale: 'ko', onboardingDone: false, goalDays: 90 }, '2026-12-17T00:00:00.000Z'),
    );
    expect(result.patch).not.toHaveProperty('locale');
    expect(result.patch).not.toHaveProperty('onboardingDone');
    expect(result.patch).not.toHaveProperty('verseCacheVersion');
  });

  it('로컬이 더 늦으면 올린다 - 방금 온보딩에서 고른 목표가 밀리면 안 된다', () => {
    const result = mergeSettings(
      local({ goalDays: 60, updatedAt: '2026-12-17T00:00:00.000Z' }),
      remote({ goalDays: 90 }, '2026-12-01T00:00:00.000Z'),
    );
    expect(result).toEqual({ patch: null, push: true });
  });

  it('시각이 같으면 아무것도 하지 않는다', () => {
    const at = '2026-12-17T00:00:00.000Z';
    expect(mergeSettings(local({ updatedAt: at }), remote({ goalDays: 90 }, at))).toEqual({
      patch: null,
      push: false,
    });
  });

  it('이 기기에서 한 번도 정한 적이 없으면 서버 값을 받는다', () => {
    const result = mergeSettings(
      local({ updatedAt: '' }),
      remote({ goalDays: 90 }, '2020-01-01T00:00:00.000Z'),
    );
    expect(result.patch?.goalDays).toBe(90);
  });
});

describe('mergeSettings - 서버에서 온 값을 믿지 않는다', () => {
  const later = '2026-12-17T00:00:00.000Z';
  const earlier = '2026-12-01T00:00:00.000Z';

  it('말이 안 되는 기간은 기본값으로 돌린다', () => {
    const result = mergeSettings(local({ updatedAt: earlier }), remote({ goalDays: -5 }, later));
    expect(result.patch?.goalDays).toBe(DEFAULT_SETTINGS.goalDays);
  });

  it('책 목록이 배열이 아니면 빈 목록으로 - 홈 화면이 떨어지면 안 된다', () => {
    const result = mergeSettings(local({ updatedAt: earlier }), remote({ goalBooks: 'x' }, later));
    expect(result.patch?.goalBooks).toEqual([]);
  });

  it('모르는 읽기 순서는 기본 차례로', () => {
    const result = mergeSettings(local({ updatedAt: earlier }), remote({ order: 'zigzag' }, later));
    expect(result.patch?.order).toBe(DEFAULT_SETTINGS.order);
  });

  it('설정이 통째로 비어 있어도 던지지 않는다', () => {
    expect(() => mergeSettings(local({ updatedAt: earlier }), remote({}, later))).not.toThrow();
  });

  it('동기화 대상 밖의 열쇠는 받지 않는다 - 서버가 보낸 것이 설정에 섞이면 안 된다', () => {
    const result = mergeSettings(
      local({ updatedAt: earlier }),
      remote({ goalDays: 90, onboardingDone: true, hacked: 1 }, later),
    );
    const keys = Object.keys(result.patch ?? {}).filter((k) => k !== 'updatedAt');
    expect(keys.every((k) => (SYNCED_FIELDS as readonly string[]).includes(k))).toBe(true);
  });
});
