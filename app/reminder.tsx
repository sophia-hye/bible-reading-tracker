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
import { dateToHhmm, formatKoTime, hhmmToDate, type AppSettings } from '../lib/settings';
import { useReadingStore } from '../lib/store/readingStore';
import { nextOccurrence } from '../src/domain/reminder';

const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';
/** 화면에 머무는 동안 '다음 알림' 표시가 낡지 않도록 갱신 */
const NOW_REFRESH_MS = 60_000;

/** '12월 10일(목) 오후 9:00' */
function formatNext(date: Date): string {
  const weekday = DAYS[(date.getDay() + 6) % 7] ?? '';
  const time = formatKoTime(
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
  );
  return `${date.getMonth() + 1}월 ${date.getDate()}일(${weekday}) ${time}`;
}

export default function ReminderScreen() {
  const router = useRouter();
  const settings = useReadingStore((s) => s.settings);
  const updateSettings = useReadingStore((s) => s.updateSettings);
  const syncReminders = useReadingStore((s) => s.syncReminders);
  const reminderSync = useReadingStore((s) => s.reminderSync);

  const [on, setOn] = useState(settings.reminderOn);
  const [time, setTime] = useState(settings.reminderTime);
  const [days, setDays] = useState<number[]>(settings.reminderDays);
  const [show, setShow] = useState(false);
  const [now, setNow] = useState(() => new Date());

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
      Alert.alert('저장 실패', '알림 설정을 저장하지 못했어요. 다시 시도해주세요.');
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
      Alert.alert('설정을 열 수 없어요', '기기 설정 앱에서 알림 권한을 직접 변경해주세요.');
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
        <Text style={styles.title}>알림</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.option}>
          <Text style={styles.optTitle}>매일 읽기 알림</Text>
          <Switch value={on} onValueChange={toggleOn} trackColor={{ true: '#111' }} />
        </View>

        {blocked && (
          <Pressable style={styles.banner} onPress={openOsSettings}>
            <Ionicons name="notifications-off-outline" size={16} color="#B91C1C" />
            <Text style={styles.bannerText}>
              기기에서 알림이 차단돼 있어 발송되지 않아요. <Text style={styles.bannerLink}>설정 열기 ›</Text>
            </Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.option, !on && styles.disabled]}
          disabled={!on}
          onPress={() => setShow(true)}
        >
          <View>
            <Text style={styles.optSub}>알림 시간</Text>
            <Text style={styles.optTitle}>{formatKoTime(time)}</Text>
          </View>
          <Text style={styles.edit}>변경</Text>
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

        <Text style={styles.kicker}>반복</Text>
        <View style={styles.daysRow}>
          {DAYS.map((d, i) => {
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

        {noDays && <Text style={styles.warn}>요일을 하나 이상 선택하면 알림이 예약돼요.</Text>}
        {leftover && (
          <Text style={styles.warn}>
            이전 알림을 정리하지 못했어요. 앱을 다시 시작하면 재시도합니다.
          </Text>
        )}

        {!SUPPORTED ? (
          <Text style={styles.note}>알림은 iOS·Android 앱에서만 동작합니다.</Text>
        ) : next && scheduled > 0 ? (
          <View style={styles.nextBox}>
            <Ionicons name="time-outline" size={16} color="#8A8780" />
            <Text style={styles.nextText}>
              다음 알림 · <Text style={styles.nextStrong}>{formatNext(next)}</Text>
            </Text>
          </View>
        ) : (
          <Text style={styles.note}>
            {on
              ? '알림을 허용하면 선택한 시간에 읽기 알림이 도착해요.'
              : '알림을 켜면 선택한 시간·요일에 읽기 알림이 도착해요.'}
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
