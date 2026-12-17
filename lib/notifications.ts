// 매일 읽기 리마인더 알림 (FR-09) — expo-notifications 로컬 스케줄 예약.
// 스케줄 산정은 src/domain/reminder.ts(순수 로직)에 위임하고, 여기서는 플랫폼 연동만 담당한다.

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { buildWeeklyTriggers, type ReminderConfig } from '../src/domain/reminder';
import type { AppSettings, Locale } from './settings';

const CHANNEL_ID = 'daily-reminder';
const IDENTIFIER_PREFIX = 'brt-reminder-';

/** 알림은 모바일 전용 — 웹에서는 예약하지 않는다 */
const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

/**
 * - granted: 허용됨
 * - askable: 아직 허용되지 않았지만 요청 가능 (Android 13+ 최초 상태는 denied+canAskAgain으로 내려온다)
 * - blocked: 거부돼 앱에서 다시 물을 수 없음 → OS 설정으로 안내해야 함
 * - undetermined: 조회 실패 등 판단 불가
 */
export type ReminderPermission = 'granted' | 'askable' | 'blocked' | 'undetermined';

export interface ReminderSyncResult {
  permission: ReminderPermission;
  /** 실제로 예약에 성공한 알림 수 */
  scheduled: number;
  /** 예약에 실패한 알림 수 */
  failed: number;
  /** 기존 예약 정리 성공 여부 — false면 원치 않는 알림이 남아 있을 수 있다 */
  cancelled: boolean;
  /** 플랫폼이 알림을 지원하지 않음(웹 등) */
  unsupported: boolean;
  /** 더 최신 동기화에 밀려 실행하지 않음 */
  superseded: boolean;
}

const CONTENT: Record<Locale, { title: string; body: string }> = {
  ko: { title: '오늘의 통독', body: '잠깐 시간을 내어 오늘 분량을 읽어볼까요?' },
  en: { title: "Today's reading", body: 'Take a moment for your reading plan.' },
};

/** 앱이 포그라운드일 때도 배너를 띄운다 — 앱 시작 시 1회 호출 */
export function configureNotificationHandler(): void {
  if (!SUPPORTED) return;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch (error) {
    // 알림 핸들러 등록 실패가 앱 전체를 막지 않도록 방어
    console.warn('알림 핸들러 등록 실패:', error);
  }
}

async function ensureAndroidChannel(locale: Locale): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: locale === 'en' ? 'Daily reading reminder' : '매일 읽기 알림',
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch (error) {
    console.warn('알림 채널 생성 실패:', error);
  }
}

function toPermission(status: Notifications.NotificationPermissionsStatus): ReminderPermission {
  if (status.status === 'granted') return 'granted';
  // Android 13+는 POST_NOTIFICATIONS를 묻기 전에도 denied로 내려오므로 canAskAgain으로 구분한다
  if (status.status === 'denied') return status.canAskAgain ? 'askable' : 'blocked';
  return status.canAskAgain ? 'askable' : 'undetermined';
}

/** 현재 알림 권한 상태 (요청하지 않음) */
export async function getReminderPermission(): Promise<ReminderPermission> {
  if (!SUPPORTED) return 'blocked';

  try {
    return toPermission(await Notifications.getPermissionsAsync());
  } catch (error) {
    console.warn('알림 권한 조회 실패:', error);
    return 'undetermined';
  }
}

/** 알림 권한 요청 — 이미 허용됐거나 영구 차단된 경우에는 팝업을 띄우지 않는다 */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!SUPPORTED) return 'blocked';

  try {
    const current = toPermission(await Notifications.getPermissionsAsync());
    if (current !== 'askable') return current;

    return toPermission(await Notifications.requestPermissionsAsync());
  } catch (error) {
    console.warn('알림 권한 요청 실패:', error);
    return 'undetermined';
  }
}

/**
 * 이 앱이 예약한 리마인더만 취소 (다른 알림은 건드리지 않음).
 * @returns 전부 취소됐으면 true. false면 원치 않는 알림이 남아 있을 수 있다.
 */
export async function cancelReminderNotifications(): Promise<boolean> {
  if (!SUPPORTED) return true;

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ours = scheduled.filter((item) => item.identifier.startsWith(IDENTIFIER_PREFIX));
    const results = await Promise.allSettled(
      ours.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)),
    );

    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      console.warn(`리마인더 취소 실패 ${failed.length}건`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('리마인더 취소 실패:', error);
    return false;
  }
}

function emptyResult(patch: Partial<ReminderSyncResult> = {}): ReminderSyncResult {
  return {
    permission: 'undetermined',
    scheduled: 0,
    failed: 0,
    cancelled: true,
    unsupported: false,
    superseded: false,
    ...patch,
  };
}

async function runSync(
  config: ReminderConfig,
  locale: Locale,
  options: { requestPermission?: boolean },
): Promise<ReminderSyncResult> {
  const triggers = buildWeeklyTriggers(config);

  // 예약할 게 없으면 권한을 묻지 않고 기존 예약만 정리
  if (triggers.length === 0) {
    const cancelled = await cancelReminderNotifications();
    return emptyResult({ permission: await getReminderPermission(), cancelled });
  }

  const permission = options.requestPermission
    ? await requestReminderPermission()
    : await getReminderPermission();

  if (permission !== 'granted') {
    return emptyResult({ permission, cancelled: await cancelReminderNotifications() });
  }

  await ensureAndroidChannel(locale);
  const cancelled = await cancelReminderNotifications();
  const content = CONTENT[locale] ?? CONTENT.ko;

  const results = await Promise.allSettled(
    triggers.map((trigger) =>
      Notifications.scheduleNotificationAsync({
        identifier: `${IDENTIFIER_PREFIX}${trigger.weekday}`,
        content: { title: content.title, body: content.body, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: trigger.weekday,
          hour: trigger.hour,
          minute: trigger.minute,
          channelId: CHANNEL_ID,
        },
      }),
    ),
  );

  const scheduled = results.filter((result) => result.status === 'fulfilled').length;
  const failed = results.length - scheduled;
  if (failed > 0) console.warn(`리마인더 예약 실패 ${failed}건`);

  return emptyResult({ permission, scheduled, failed, cancelled });
}

// 동기화는 "조회 → 취소 → 재예약"의 비원자적 연속이라 겹쳐 돌면 오래된 설정이 이길 수 있다.
// 호출을 직렬화하고, 더 최신 호출이 들어온 뒤의 오래된 작업은 건너뛴다(마지막 호출이 승리).
let queue: Promise<unknown> = Promise.resolve();
let generation = 0;

/**
 * 설정값에 맞춰 리마인더를 다시 예약한다 (기존 예약은 모두 취소 후 재생성).
 * 알림이 꺼져 있거나 요일이 없으면 전부 취소만 수행한다.
 * `requestPermission: true`일 때만 권한 팝업을 띄운다 — 자동 동기화에서는 조용히 넘어간다.
 */
export function syncReminderNotifications(
  config: ReminderConfig,
  locale: Locale,
  options: { requestPermission?: boolean } = {},
): Promise<ReminderSyncResult> {
  if (!SUPPORTED) {
    return Promise.resolve(emptyResult({ permission: 'blocked', unsupported: true }));
  }

  const mine = ++generation;
  const run = queue.then(() =>
    mine === generation
      ? runSync(config, locale, options)
      : emptyResult({ cancelled: false, superseded: true }),
  );
  queue = run.catch(() => undefined);
  return run;
}

/** 앱 설정에서 리마인더 값만 추출해 동기화 — 스토어/화면 공용 진입점 */
export function syncRemindersFromSettings(
  settings: Pick<AppSettings, 'reminderOn' | 'reminderTime' | 'reminderDays' | 'locale'>,
  options: { requestPermission?: boolean } = {},
): Promise<ReminderSyncResult> {
  return syncReminderNotifications(
    { on: settings.reminderOn, time: settings.reminderTime, days: settings.reminderDays },
    settings.locale,
    options,
  );
}
