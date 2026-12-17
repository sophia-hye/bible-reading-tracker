import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dateToHhmm, hhmmToDate, type AppSettings } from '../lib/settings';
import { useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { formatTime, formatWhen, weekdayLabels } from '../src/domain/clockText';
import { nextOccurrence } from '../src/domain/reminder';

const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';
/** 화면에 머무는 동안 '다음 알림' 표시가 낡지 않도록 갱신 */
const NOW_REFRESH_MS = 60_000;

export default function ReminderScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const settings = useReadingStore((s) => s.settings);
  const updateSettings = useReadingStore((s) => s.updateSettings);
  const syncReminders = useReadingStore((s) => s.syncReminders);
  const reminderSync = useReadingStore((s) => s.reminderSync);

  const [on, setOn] = useState(settings.reminderOn);
  const [time, setTime] = useState(settings.reminderTime);
  const [days, setDays] = useState<number[]>(settings.reminderDays);
  const [show, setShow] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // days는 고른 요일(숫자)이라 이름이 겹친다 — 글자는 dayLabels로 받는다
  const dayLabels = weekdayLabels(locale);

  // 저장된 설정이 바뀌면(초기화 완료 포함) 입력 상태를 맞춘다 — 기본값을 되덮어쓰지 않도록
  useEffect(() => {
    setOn(settings.reminderOn);
    setTime(settings.reminderTime);
    setDays(settings.reminderDays);
  }, [settings.reminderOn, settings.reminderTime, settings.reminderDays]);

  // 화면 진입 시 권한 확인 — 켜져 있는데 아직 허용 전이면 이때 요청한다
  useEffect(() => {
    void syncReminders({ requestPermission: settings.reminderOn }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // OS 설정에서 알림을 허용/차단하고 돌아온 경우를 반영
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setNow(new Date());
      void syncReminders().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [syncReminders]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), NOW_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const save = async (patch: Partial<AppSettings>) => {
    try {
      await updateSettings(patch);
      setNow(new Date());
    } catch (error) {
      console.error('알림 설정 저장 실패:', error);
      Alert.alert(t('reminder.saveFailedTitle'), t('reminder.saveFailedBody'));
    }
  };

  const toggleOn = (value: boolean) => {
    setOn(value);
    void save({ reminderOn: value });
  };

  const toggleDay = (day: number) => {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    setDays(next);
    void save({ reminderDays: next });
  };

  const openOsSettings = () => {
    Linking.openSettings().catch((error) => {
      console.warn('OS 설정 열기 실패:', error);
      Alert.alert(t('reminder.osFailedTitle'), t('reminder.osFailedBody'));
    });
  };

  const next = nextOccurrence({ on, time, days }, now);
  const blocked = on && reminderSync?.permission === 'blocked';
  const noDays = on && days.length === 0;
  const scheduled = reminderSync?.scheduled ?? 0;
  const leftover = reminderSync?.cancelled === false;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.title}>{t('reminder.title')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.option}>
          <Text style={styles.optTitle}>{t('reminder.daily')}</Text>
          <Switch value={on} onValueChange={toggleOn} trackColor={{ true: '#111' }} />
        </View>

        {blocked && (
          <Pressable style={styles.banner} onPress={openOsSettings}>
            <Ionicons name="notifications-off-outline" size={16} color="#B91C1C" />
            <Text style={styles.bannerText}>
              {t('reminder.blocked')} <Text style={styles.bannerLink}>{t('reminder.openSettings')}</Text>
            </Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.option, !on && styles.disabled]}
          disabled={!on}
          onPress={() => setShow(true)}
        >
          <View>
            <Text style={styles.optSub}>{t('reminder.time')}</Text>
            <Text style={styles.optTitle}>{formatTime(time, locale)}</Text>
          </View>
          <Text style={styles.edit}>{t('reminder.change')}</Text>
        </Pressable>
        {show && (
          <View style={styles.pickerWrap}>
            <DateTimePicker
              value={hhmmToDate(time)}
              mode="time"
              is24Hour={false}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              themeVariant="light"
              textColor="#222222"
              onChange={(_e, d) => {
                setShow(Platform.OS === 'ios');
                if (d) {
                  const v = dateToHhmm(d);
                  setTime(v);
                  void save({ reminderTime: v });
                }
              }}
            />
          </View>
        )}

        <Text style={styles.kicker}>{t('reminder.repeat')}</Text>
        <View style={styles.daysRow}>
          {dayLabels.map((d, i) => {
            const active = days.includes(i);
            return (
              <Pressable
                key={i}
                style={[styles.day, active && styles.dayOn, !on && styles.disabled]}
                onPress={() => toggleDay(i)}
                disabled={!on}
              >
                <Text style={[styles.dayText, active && styles.dayTextOn]}>{d}</Text>
              </Pressable>
            );
          })}
        </View>

        {noDays && <Text style={styles.warn}>{t('reminder.noDays')}</Text>}
        {leftover && (
          <Text style={styles.warn}>{t('reminder.leftover')}</Text>
        )}

        {!SUPPORTED ? (
          <Text style={styles.note}>{t('reminder.unsupported')}</Text>
        ) : next && scheduled > 0 ? (
          <View style={styles.nextBox}>
            <Ionicons name="time-outline" size={16} color="#8A8780" />
            <Text style={styles.nextText}>
              {t('reminder.next')}
              <Text style={styles.nextStrong}>{formatWhen(next, locale)}</Text>
            </Text>
          </View>
        ) : (
          <Text style={styles.note}>
            {on ? t('reminder.needPermission') : t('reminder.offHint')}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 4 },
  title: { fontSize: 20, fontWeight: '700', color: '#111' },
  content: { padding: 20, paddingBottom: 40 },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFF', borderRadius: 14, borderWidth: 1, borderColor: '#EFEDE7', padding: 16, marginBottom: 10 },
  disabled: { opacity: 0.5 },
  optTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  optSub: { fontSize: 13, color: '#8A8780', marginBottom: 2 },
  edit: { fontSize: 13, color: '#B91C1C', fontWeight: '600' },
  pickerWrap: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#EFEDE7', marginBottom: 10 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FEF2F2', borderRadius: 12, borderWidth: 1, borderColor: '#FCDADA', padding: 12, marginBottom: 10 },
  bannerText: { flex: 1, fontSize: 13, color: '#7F1D1D', lineHeight: 19 },
  bannerLink: { fontWeight: '700', color: '#B91C1C' },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: '#8A8780', textTransform: 'uppercase', marginTop: 18, marginBottom: 10 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: '#D8D5CE', alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: '#111', borderColor: '#111' },
  dayText: { fontSize: 13, color: '#8A8780' },
  dayTextOn: { color: '#FFF', fontWeight: '600' },
  warn: { fontSize: 13, color: '#B91C1C', marginTop: 14 },
  nextBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF', borderRadius: 12, borderWidth: 1, borderColor: '#EFEDE7', padding: 14, marginTop: 20 },
  nextText: { flex: 1, fontSize: 13, color: '#8A8780' },
  nextStrong: { color: '#111', fontWeight: '600' },
  note: { fontSize: 12, color: '#A8A59E', marginTop: 20, lineHeight: 18 },
});
