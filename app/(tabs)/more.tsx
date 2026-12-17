import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TRANSLATIONS } from '../../lib/bibleText';
import { useT } from '../../lib/i18n';
import type { CheckUnit } from '../../lib/settings';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { isSupabaseConfigured } from '../../lib/supabase';
import { formatPhone } from '../../src/domain/phone';
import { UI_LOCALES, UI_LOCALE_NAMES } from '../../src/domain/uiLocale';
import { useStyles, useColors, type Colors } from '../../lib/theme';
import { THEME_CHOICES, type ThemeChoice } from '../../src/domain/theme';

function Item({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
}) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={20} color={c.muted} style={{ width: 28 }} />
      <Text style={styles.label}>{label}</Text>
      {value ? <Text style={styles.value}>{value}</Text> : null}
    </View>
  );
}

/** 고른 값마다 보여 줄 이름 */
const THEME_LABEL: Record<ThemeChoice, 'more.themeSystem' | 'more.themeLight' | 'more.themeDark'> =
  {
    system: 'more.themeSystem',
    light: 'more.themeLight',
    dark: 'more.themeDark',
  };

export default function MoreScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const {
    email,
    phone,
    userId,
    syncing,
    settings,
    sync,
    updateSettings,
    setCheckUnit,
    reconcileChapters,
  } = useReadingStore();
  const signedIn = userId !== GUEST;
  const canVerseUnit = usePremiumStore((s) => s.can('verseUnit'));
  const premium = usePremiumStore((s) => s.entitlement.premium);

  const onReconcile = () => {
    const n = reconcileChapters();
    Alert.alert(
      t('more.reconcile'),
      n > 0 ? t('more.reconcileDone', { n }) : t('more.reconcileNone'),
    );
  };

  const changeUnit = (unit: CheckUnit) => {
    // 절 단위는 프리미엄이다(FR-42·49) — 막는 대신 무엇이 무료로 남는지 보여 주는 화면으로
    if (unit === 'verse' && !canVerseUnit) {
      router.push({ pathname: '/premium', params: { reason: 'verseUnit' } });
      return;
    }
    setCheckUnit(unit).catch(() => Alert.alert(t('common.saveFailed')));
  };

  const onCheckUnit = () => {
    Alert.alert(t('more.checkUnit'), undefined, [
      { text: t('tracker.unitVerse'), onPress: () => changeUnit('verse') },
      { text: t('tracker.unitChapter'), onPress: () => changeUnit('chapter') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const onTheme = () => {
    Alert.alert(t('more.theme'), undefined, [
      ...THEME_CHOICES.map((choice) => ({
        text: t(THEME_LABEL[choice]),
        onPress: () => void updateSettings({ theme: choice }),
      })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const onLanguage = () => {
    Alert.alert(t('more.language'), undefined, [
      // 말 이름은 그 말로 적는다 — 모르는 말로 "Korean"이라 써 두면 고를 수 없다
      ...UI_LOCALES.map((code) => ({
        text: UI_LOCALE_NAMES[code],
        onPress: () => void updateSettings({ locale: code }),
      })),
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>{t('more.title')}</Text>

        {/* 마이페이지 — 계정·구독·유료 역본을 한곳에 모았다 (FR-54) */}
        <View style={styles.group}>
          <Pressable style={styles.row} onPress={() => router.push('/account')}>
            <Ionicons
              name={signedIn ? 'person-circle-outline' : 'person-outline'}
              size={20}
              color={c.muted}
              style={{ width: 28 }}
            />
            <Text style={styles.label}>{t('more.account')}</Text>
            <Text style={styles.value} numberOfLines={1}>
              {signedIn
                ? phone !== null
                  ? formatPhone(phone)
                  : (email ?? '')
                : t('account.guest')}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
          {signedIn && (
            <Pressable style={styles.row} onPress={() => sync()}>
              <Ionicons name="sync-outline" size={20} color={c.muted} style={{ width: 28 }} />
              <Text style={styles.label}>{syncing ? t('more.syncing') : t('more.syncNow')}</Text>
            </Pressable>
          )}
        </View>

        {/* 프리미엄 (FR-49) + 프리미엄 기능으로 가는 길 (FR-22·연말 리포트) */}
        <View style={styles.group}>
          <Pressable style={styles.row} onPress={() => router.push('/premium')}>
            <Ionicons name="star-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.premium')}</Text>
            {premium && <Text style={styles.value}>{t('premium.active')}</Text>}
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/notes')}>
            <Ionicons
              name="document-text-outline"
              size={20}
              color={c.muted}
              style={{ width: 28 }}
            />
            <Text style={styles.label}>{t('more.notes')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/year-report')}>
            <Ionicons name="sparkles-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.yearReport')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
        </View>

        {/* 통독 목표 */}
        <View style={styles.group}>
          <Pressable style={styles.row} onPress={() => router.push('/goal')}>
            <Ionicons name="golf-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.goal')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={onCheckUnit}>
            <Ionicons
              name="checkmark-done-outline"
              size={20}
              color={c.muted}
              style={{ width: 28 }}
            />
            <Text style={styles.label}>{t('more.checkUnit')}</Text>
            <Text style={styles.value}>
              {settings.checkUnit === 'chapter' || !canVerseUnit
                ? t('tracker.unitChapter')
                : t('tracker.unitVerse')}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
        </View>

        {/* 통계/성취 */}
        <View style={styles.group}>
          <Pressable style={styles.row} onPress={() => router.push('/search')}>
            <Ionicons name="search-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.search')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/stats')}>
            <Ionicons name="stats-chart-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.stats')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/mission')}>
            <Ionicons name="flag-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.mission')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/badges')}>
            <Ionicons name="star-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.badges')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push('/share')}>
            <Ionicons name="share-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.share')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
        </View>

        {/* 설정 */}
        <View style={styles.group}>
          <Pressable style={styles.row} onPress={() => router.push('/reminder')}>
            <Ionicons
              name="notifications-outline"
              size={20}
              color={c.muted}
              style={{ width: 28 }}
            />
            <Text style={styles.label}>{t('more.notifications')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          {/* 테마는 기기마다 따로 둔다 - 동기화하지 않는다 (lib/settings.ts) */}
          <Pressable style={styles.row} onPress={onTheme}>
            <Ionicons name="contrast-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.theme')}</Text>
            <Text style={styles.value}>{t(THEME_LABEL[settings.theme])}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
          <Pressable style={styles.row} onPress={onLanguage}>
            <Ionicons name="language-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.language')}</Text>
            <Text style={styles.value}>{UI_LOCALE_NAMES[settings.locale]}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={{ marginLeft: 6 }} />
          </Pressable>
          <Item
            icon={
              signedIn
                ? 'cloud-done-outline'
                : isSupabaseConfigured
                  ? 'cloud-outline'
                  : 'cloud-offline-outline'
            }
            label={t('more.sync')}
            value={
              signedIn
                ? t('more.cloudConnected')
                : isSupabaseConfigured
                  ? t('more.loginNeeded')
                  : t('more.localOnly')
            }
          />
          <Item icon="information-circle-outline" label={t('more.version')} value="0.9.0" />
          <Pressable style={styles.row} onPress={onReconcile}>
            <Ionicons name="construct-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.reconcile')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
          <Pressable style={styles.row} onPress={() => updateSettings({ onboardingDone: false })}>
            <Ionicons name="refresh-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.label}>{t('more.replayOnboarding')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
        </View>

        {/* 성명표시권 이행 — 번들 역본의 출처를 앱 안에 항상 밝혀 둔다 */}
        <Text style={styles.sourceTitle}>{t('more.textSource')}</Text>
        {TRANSLATIONS.map((item) => (
          <Text key={item.id} style={styles.sourceLine}>
            {item.label} — {item.attribution}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingBottom: 40 },
    h1: { fontSize: 30, fontWeight: '700', color: c.text, marginBottom: 16 },
    group: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
      marginBottom: 16,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 16,
      borderTopWidth: 1,
      borderTopColor: c.bg,
    },
    label: { flex: 1, fontSize: 15, color: c.textBody },
    value: { fontSize: 14, color: c.muted },
    note: { marginTop: 4, fontSize: 13, color: c.faint, lineHeight: 19 },
    sourceTitle: {
      marginTop: 4,
      marginBottom: 6,
      fontSize: 12,
      fontWeight: '600',
      color: c.faint,
    },
    sourceLine: { fontSize: 12, color: c.faint, lineHeight: 18 },
  });
