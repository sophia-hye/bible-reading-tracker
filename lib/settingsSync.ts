// 설정 동기화의 규칙. 서버와 주고받는 일(IO)은 여기 없다 — 무엇을 보내고 무엇을 받을지만 정한다.
//
// 읽음 기록과 달리 설정은 계정마다 **한 덩어리**다. 그래서 행별 dirty 표시도, 커서도 없다.
// 늦게 고친 쪽이 통째로 이긴다(LWW). 필드별로 가르지 않는 이유는 설정이 서로 맞물려 있기
// 때문이다 — 목표 범위(goalBooks)만 새 기기 것으로, 기간(goalDays)은 옛 기기 것으로 섞이면
// 어느 쪽에서도 정한 적 없는 목표가 생긴다.

import type { RemoteUserSettings } from '../src/services/remote';
import { DEFAULT_SETTINGS, migrateSettings, type AppSettings } from './settings';

// 서버와 오가는 모양은 창구(src/services/remote)가 쥔다 — 여기서 또 적으면 두 벌이 어긋난다
export type { RemoteUserSettings };

/**
 * 계정을 따라다니는 설정.
 *
 * 여기 없는 것은 기기의 것이다. `locale`은 그 기기를 쥔 사람이 읽는 말이고,
 * `verseCacheVersion`은 그 기기에 깔린 판이 쓰는 캐시 번호이며, `onboardingDone`은
 * 이 기기에서 알림 권한까지 받았는지를 뜻한다 — 옛 폰이 끝냈다고 새 폰에서 건너뛰면
 * 권한을 한 번도 묻지 않은 채 알림을 예약하게 된다.
 *
 * 리마인더는 계정의 것으로 본다. 밤 9시에 읽는 습관은 기기가 아니라 사람에게 붙어 있다.
 * 받은 뒤 OS 스케줄에 다시 반영하는 일은 설정을 적용하는 쪽(readingStore.updateSettings)이 한다.
 */
export const SYNCED_FIELDS = [
  'translation',
  'order',
  'customOrder',
  'goalKind',
  'goalPreset',
  'goalBooks',
  'goalDays',
  'goalStartedOn',
  'checkUnit',
  'missionTarget',
  'reminderOn',
  'reminderTime',
  'reminderDays',
] as const;

export type SyncedField = (typeof SYNCED_FIELDS)[number];
export type SyncedSettings = Pick<AppSettings, SyncedField>;

/** 서버로 올릴 몫만 추린다. 배열은 복사해 둔다 — 올리는 값이 뒤에서 변하면 안 된다 */
export function syncedPart(settings: AppSettings): SyncedSettings {
  return {
    translation: settings.translation,
    order: settings.order,
    customOrder: [...settings.customOrder],
    goalKind: settings.goalKind,
    goalPreset: settings.goalPreset,
    goalBooks: [...settings.goalBooks],
    goalDays: settings.goalDays,
    goalStartedOn: settings.goalStartedOn,
    checkUnit: settings.checkUnit,
    missionTarget: settings.missionTarget,
    reminderOn: settings.reminderOn,
    reminderTime: settings.reminderTime,
    reminderDays: [...settings.reminderDays],
  };
}

/**
 * 서버에서 온 날것을 이 앱이 아는 모양으로 깎는다.
 *
 * 기본값 위에 덮어 `migrateSettings`에 통째로 넘긴다 — 기간이 음수거나 책 목록이 배열이
 * 아닌 값 하나가 진도 계산을 NaN으로 물들이거나 화면을 떨어뜨리는 자리라, 검역은 이미
 * 거기 한 벌 있다. 두 벌로 적으면 한쪽만 고치는 날이 온다.
 */
function sanitizeRemote(raw: Record<string, unknown>): SyncedSettings {
  return syncedPart(migrateSettings({ ...DEFAULT_SETTINGS, ...raw }));
}

export interface SettingsMerge {
  /** 로컬에 적을 변경. 적을 것이 없으면 null */
  patch: Partial<AppSettings> | null;
  /** 이 기기의 설정을 서버로 올려야 하는가 */
  push: boolean;
}

/**
 * 로컬과 서버 설정을 견준다.
 *
 * 한 번도 고친 적 없는 기기(`updatedAt`이 빈 값)는 서버에 아무것도 올리지 않는다 —
 * 막 깐 앱의 기본값이 계정에 쌓아 둔 목표를 덮는 일이 이 규칙 하나로 막힌다.
 * 반대로 서버가 비어 있으면(`remote === null`) 이 기기의 설정이 그 계정의 첫 설정이 된다.
 */
export function mergeSettings(
  local: AppSettings,
  remote: RemoteUserSettings | null,
): SettingsMerge {
  if (remote === null) return { patch: null, push: local.updatedAt !== '' };
  if (remote.updatedAt > local.updatedAt) {
    return {
      patch: { ...sanitizeRemote(remote.settings), updatedAt: remote.updatedAt },
      push: false,
    };
  }
  return { patch: null, push: remote.updatedAt < local.updatedAt };
}
