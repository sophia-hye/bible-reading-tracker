// lib/notifications.ts 단위 테스트 — expo-notifications / react-native은 모킹.

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  SchedulableTriggerInputTypes: { WEEKLY: 'weekly' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
}));

import * as ExpoNotifications from 'expo-notifications';
import {
  cancelReminderNotifications,
  getReminderPermission,
  syncReminderNotifications,
} from './notifications';
import type { ReminderConfig } from '../src/domain/reminder';

const api = ExpoNotifications as unknown as {
  setNotificationChannelAsync: jest.Mock;
  getPermissionsAsync: jest.Mock;
  requestPermissionsAsync: jest.Mock;
  getAllScheduledNotificationsAsync: jest.Mock;
  cancelScheduledNotificationAsync: jest.Mock;
  scheduleNotificationAsync: jest.Mock;
};

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function cfg(patch: Partial<ReminderConfig> = {}): ReminderConfig {
  return { on: true, time: '21:00', days: ALL_DAYS, ...patch };
}

/** 예약 호출에 쓰인 weekday 목록 */
function scheduledWeekdays(): number[] {
  return api.scheduleNotificationAsync.mock.calls
    .map((call) => (call[0] as { trigger: { weekday: number } }).trigger.weekday)
    .sort((a, b) => a - b);
}

function cancelledIds(): string[] {
  return api.cancelScheduledNotificationAsync.mock.calls.map((call) => String(call[0]));
}

/** 현재 OS에 예약돼 있다고 가정할 알림 목록 설정 */
function existing(...identifiers: string[]) {
  api.getAllScheduledNotificationsAsync.mockResolvedValue(
    identifiers.map((identifier) => ({ identifier })),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  api.setNotificationChannelAsync.mockResolvedValue(undefined);
  api.getPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });
  api.requestPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });
  api.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  api.cancelScheduledNotificationAsync.mockResolvedValue(undefined);
  api.scheduleNotificationAsync.mockResolvedValue('id');
});

describe('syncReminderNotifications — 권한 허용 상태', () => {
  it('선택한 요일 수만큼 주간 알림을 예약한다', async () => {
    const result = await syncReminderNotifications(cfg({ days: [0, 2, 4] }), 'ko');

    expect(result.scheduled).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.permission).toBe('granted');
    expect(scheduledWeekdays()).toEqual([2, 4, 6]);
  });

  it('요일이 줄어들면 빠진 요일의 기존 알림을 취소한다', async () => {
    existing('brt-reminder-2', 'brt-reminder-4', 'brt-reminder-6');

    await syncReminderNotifications(cfg({ days: [0] }), 'ko');

    expect(cancelledIds()).toEqual(
      expect.arrayContaining(['brt-reminder-2', 'brt-reminder-4', 'brt-reminder-6']),
    );
    expect(scheduledWeekdays()).toEqual([2]);
  });

  it('이 앱의 리마인더가 아닌 알림은 취소하지 않는다', async () => {
    existing('brt-reminder-2', 'other-app-notification', 'brt-badge-1');

    await syncReminderNotifications(cfg({ days: [0] }), 'ko');

    expect(cancelledIds()).toEqual(['brt-reminder-2']);
  });

  it('일부 예약이 실패하면 성공 개수와 실패 개수를 함께 보고한다', async () => {
    api.scheduleNotificationAsync
      .mockResolvedValueOnce('ok')
      .mockRejectedValueOnce(new Error('native failure'))
      .mockResolvedValueOnce('ok');

    const result = await syncReminderNotifications(cfg({ days: [0, 1, 2] }), 'ko');

    expect(result.scheduled).toBe(2);
    expect(result.failed).toBe(1);
  });
});

describe('syncReminderNotifications — 예약할 알림이 없을 때', () => {
  it('알림이 꺼져 있으면 권한을 묻지 않고 기존 예약만 취소한다', async () => {
    existing('brt-reminder-2', 'brt-reminder-3');

    const result = await syncReminderNotifications(cfg({ on: false }), 'ko', {
      requestPermission: true,
    });

    expect(api.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(result.scheduled).toBe(0);
    expect(result.cancelled).toBe(true);
    expect(cancelledIds()).toEqual(['brt-reminder-2', 'brt-reminder-3']);
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('취소가 실패하면 cancelled=false로 전파한다', async () => {
    api.getAllScheduledNotificationsAsync.mockRejectedValue(new Error('native failure'));

    const result = await syncReminderNotifications(cfg({ on: false }), 'ko');

    expect(result.cancelled).toBe(false);
  });

  it('개별 취소가 실패해도 cancelled=false로 전파한다', async () => {
    existing('brt-reminder-2');
    api.cancelScheduledNotificationAsync.mockRejectedValue(new Error('native failure'));

    const result = await syncReminderNotifications(cfg({ on: false }), 'ko');

    expect(result.cancelled).toBe(false);
  });
});

describe('권한 처리', () => {
  it('requestPermission 없이 호출하면 팝업을 띄우지 않는다', async () => {
    await syncReminderNotifications(cfg(), 'ko');

    expect(api.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('권한이 영구 차단(blocked)이면 예약하지 않고 기존 예약을 정리한다', async () => {
    api.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false });
    existing('brt-reminder-2');

    const result = await syncReminderNotifications(cfg(), 'ko', { requestPermission: true });

    expect(result.permission).toBe('blocked');
    expect(result.scheduled).toBe(0);
    expect(api.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(cancelledIds()).toEqual(['brt-reminder-2']);
  });

  it('Android 13+ 최초 상태(denied + canAskAgain)는 askable로 보고한다', async () => {
    api.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: true });

    await expect(getReminderPermission()).resolves.toBe('askable');
  });

  it('askable 상태에서 requestPermission을 주면 팝업을 띄우고 예약한다', async () => {
    api.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: true });
    api.requestPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });

    const result = await syncReminderNotifications(cfg({ days: [0] }), 'ko', {
      requestPermission: true,
    });

    expect(api.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(result.permission).toBe('granted');
    expect(result.scheduled).toBe(1);
  });

  it('팝업에서 거부하면 예약하지 않는다', async () => {
    api.getPermissionsAsync.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    api.requestPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false });

    const result = await syncReminderNotifications(cfg(), 'ko', { requestPermission: true });

    expect(result.permission).toBe('blocked');
    expect(result.scheduled).toBe(0);
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('이미 허용된 상태면 권한을 다시 요청하지 않는다', async () => {
    await syncReminderNotifications(cfg(), 'ko', { requestPermission: true });

    expect(api.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('권한 조회가 실패하면 undetermined로 보고한다', async () => {
    api.getPermissionsAsync.mockRejectedValue(new Error('native failure'));

    await expect(getReminderPermission()).resolves.toBe('undetermined');
  });
});

describe('동시 호출 직렬화', () => {
  it('겹쳐 호출되면 마지막 설정이 최종 상태가 된다', async () => {
    const [first, second] = await Promise.all([
      syncReminderNotifications(cfg({ days: ALL_DAYS }), 'ko'),
      syncReminderNotifications(cfg({ days: [0] }), 'ko'),
    ]);

    expect(first.superseded).toBe(true);
    expect(first.scheduled).toBe(0);
    expect(second.superseded).toBe(false);
    expect(second.scheduled).toBe(1);
    expect(scheduledWeekdays()).toEqual([2]);
  });

  it('끄기 요청이 마지막이면 예약이 남지 않는다', async () => {
    const [, last] = await Promise.all([
      syncReminderNotifications(cfg({ days: ALL_DAYS }), 'ko'),
      syncReminderNotifications(cfg({ on: false }), 'ko'),
    ]);

    expect(last.scheduled).toBe(0);
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('cancelReminderNotifications', () => {
  it('성공하면 true', async () => {
    existing('brt-reminder-2');
    await expect(cancelReminderNotifications()).resolves.toBe(true);
  });

  it('실패하면 false', async () => {
    api.getAllScheduledNotificationsAsync.mockRejectedValue(new Error('native failure'));
    await expect(cancelReminderNotifications()).resolves.toBe(false);
  });
});
