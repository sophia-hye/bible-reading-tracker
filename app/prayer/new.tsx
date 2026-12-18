// 기도제목 나누기 (FR-33).
//
// 기간은 네 갈래다 — 계속 두기 / 7일 / 30일 / 직접. 만료일은 앱이 계산해서 넘긴다
// (src/domain/post.ts). 기간을 고르면 언제까지 목록에 있는지 바로 보여 준다.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale, useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { useTermsGate } from '../../lib/useTermsGate';
import { hasBanned } from '../../src/domain/wordFilter';
import { useColors, useStyles, type Colors } from '../../lib/theme';
import { formatDay } from '../../src/domain/clockText';
import { PRAYER_LIVES, expiresOn, type PrayerLife } from '../../src/domain/post';

const MAX_BODY = 1000;
const DEFAULT_CUSTOM_DAYS = 14;

const LIFE_LABEL: Record<PrayerLife, string> = {
  none: 'comm.prayerLifeNone',
  d7: 'comm.prayerLifeD7',
  d30: 'comm.prayerLifeD30',
  custom: 'comm.prayerLifeCustom',
};

export default function NewPrayerScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const params = useLocalSearchParams<{ group?: string }>();
  const activeId = useCommunityStore((s) => s.activeId);
  const { busy, error, createPost, clearError } = useCommunityStore();
  // 약관에 동의해야 글을 올릴 수 있다 (FR-38)
  const terms = useTermsGate();

  const groupId = params.group ?? activeId;

  const [body, setBody] = useState('');
  const [life, setLife] = useState<PrayerLife>('none');
  const [customDays, setCustomDays] = useState(String(DEFAULT_CUSTOM_DAYS));

  const days = Number.parseInt(customDays, 10);
  const expires = expiresOn({
    life,
    createdOn: new Date().toISOString().slice(0, 10),
    customDays: Number.isFinite(days) ? days : undefined,
  });
  const ready = body.trim().length > 0 && groupId !== null;

  const submit = async () => {
    if (groupId === null) return;
    clearError();
    if (!terms.require()) return;
    // 올리기 전에 거른다 (Apple 1.2). 글은 고치지 않고 막기만 한다
    if (hasBanned(body)) {
      Alert.alert(t('filter.title'), t('filter.body'));
      return;
    }
    const ok = await createPost(groupId, body, life, Number.isFinite(days) ? days : undefined);
    if (ok) router.back();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('comm.prayerNew')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{t('comm.prayerBody')}</Text>
        <TextInput
          style={styles.body}
          placeholder={t('comm.prayerBodyHint')}
          placeholderTextColor={c.faint}
          value={body}
          onChangeText={setBody}
          maxLength={MAX_BODY}
          multiline
          textAlignVertical="top"
        />
        <Text style={styles.hint}>{t('comm.prayerBodyHint')}</Text>

        <Text style={styles.label}>{t('comm.prayerLife')}</Text>
        <View style={styles.chips}>
          {PRAYER_LIVES.map((choice) => (
            <Pressable
              key={choice}
              style={[styles.chip, life === choice && styles.chipOn]}
              onPress={() => setLife(choice)}
              accessibilityRole="radio"
              accessibilityState={{ selected: life === choice }}
            >
              <Text style={[styles.chipText, life === choice && styles.chipTextOn]}>
                {t(LIFE_LABEL[choice])}
              </Text>
            </Pressable>
          ))}
        </View>

        {life === 'custom' ? (
          <TextInput
            style={styles.days}
            value={customDays}
            onChangeText={setCustomDays}
            keyboardType="number-pad"
            maxLength={3}
            accessibilityLabel={t('comm.prayerLife')}
          />
        ) : null}

        {/* 언제 사라지는지 미리 보여 준다 — 어느 날 갑자기 없어진 것처럼 느끼지 않도록 */}
        <Text style={styles.until}>
          {expires === null
            ? t('comm.prayerForever')
            : t('comm.prayerUntil', {
                date: formatDay(new Date(`${expires}T00:00:00Z`), locale),
              })}
        </Text>

        {error !== null ? <Text style={styles.error}>{t(error)}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={[styles.primary, (!ready || busy) && styles.primaryOff]}
          onPress={submit}
          disabled={!ready || busy}
        >
          {busy ? (
            <ActivityIndicator color={c.onAccent} />
          ) : (
            <Text style={styles.primaryText}>{t('comm.prayerPost')}</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    title: { fontSize: 16, fontWeight: '700', color: c.text },
    content: { padding: 20, paddingBottom: 40 },
    label: { fontSize: 13, fontWeight: '700', color: c.textSoft, marginTop: 18, marginBottom: 8 },
    body: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      padding: 14,
      minHeight: 140,
      fontSize: 15,
      lineHeight: 23,
      color: c.textBody,
    },
    hint: { fontSize: 12, color: c.muted, marginTop: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      borderWidth: 1,
      borderColor: c.borderStrong,
      borderRadius: 16,
      paddingHorizontal: 13,
      paddingVertical: 7,
      backgroundColor: c.surface,
    },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    chipText: { fontSize: 13, color: c.textBody },
    chipTextOn: { color: c.onAccent, fontWeight: '700' },
    days: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginTop: 10,
      width: 96,
      fontSize: 15,
      color: c.textBody,
    },
    until: { fontSize: 13, color: c.accent, fontWeight: '600', marginTop: 14 },
    error: { fontSize: 13, color: c.accent, marginTop: 16 },
    footer: { paddingHorizontal: 20, paddingBottom: 12 },
    primary: {
      backgroundColor: c.accent,
      borderRadius: 26,
      paddingVertical: 16,
      alignItems: 'center',
    },
    primaryOff: { opacity: 0.4 },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
  });
