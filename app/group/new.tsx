// 그룹 만들기 (FR-69). 만들기만 프리미엄이고, 초대받아 들어가는 것은 누구나 무료다.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import { goalScopeName, useLocale, useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { useTermsGate } from '../../lib/useTermsGate';
import { hasBanned } from '../../src/domain/wordFilter';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { formatInviteCode } from '../../src/domain/inviteCode';
import { GROUP_GOAL_KINDS, goalChaptersFor } from '../../src/domain/group';
import { useStyles, useColors, type Colors } from '../../lib/theme';

const DAY_CHOICES: readonly (number | null)[] = [null, 30, 90, 180, 365];

export default function NewGroupScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const canCreate = usePremiumStore((s) => s.can('groupCreate'));
  const premiumReady = usePremiumStore((s) => s.ready);
  const { busy, error, createGroup, clearError, groups } = useCommunityStore();
  // 약관에 동의해야 그룹을 만들 수 있다 (FR-38)
  const terms = useTermsGate();

  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [goalKind, setGoalKind] = useState<string>('whole');
  const [days, setDays] = useState<number | null>(null);
  // 통독 장 수로 줄 세우는 것이 부담인 그룹이 있다. 그 그룹의 문화를 만들 때 정한다
  const [showRanking, setShowRanking] = useState(true);

  const goalChapters = goalChaptersFor(goalKind, BIBLE_BOOKS);
  const ready = name.trim().length > 0 && nickname.trim().length > 0;

  // 프리미엄이 아니면 막는 대신 무엇이 무료로 남는지 보여 주는 화면으로 보낸다.
  // 그리는 중에 옮기면 React가 경고하므로 효과에서 옮긴다 — 부르는 쪽도 먼저 막는다
  useEffect(() => {
    // 판정이 끝나기 전에는 되돌리지 않는다 — 산 사람을 상품 화면으로 튕기게 된다
    if (premiumReady && !canCreate)
      router.replace({
        pathname: '/premium',
        params: { reason: 'groupCreate' },
      });
  }, [premiumReady, canCreate, router]);

  const submit = async () => {
    clearError();
    if (!terms.require()) return;
    // 그룹 이름과 닉네임도 남에게 보이는 글이다 (Apple 1.2)
    if (hasBanned(name) || hasBanned(nickname)) {
      Alert.alert(t('filter.title'), t('filter.nameBody'));
      return;
    }
    const id = await createGroup({
      name: name.trim(),
      nickname: nickname.trim(),
      goalKind,
      goalChapters,
      goalDays: days,
      showRanking,
    });
    if (id === null) return;
    const made = useCommunityStore.getState().groups.find((g) => g.id === id);
    const code = made === undefined ? '' : formatInviteCode(made.inviteCode);
    Alert.alert(t('comm.createdTitle'), t('comm.createdBody', { code }), [
      { text: t('common.ok'), onPress: () => router.back() },
    ]);
  };

  if (!canCreate) return null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('comm.newTitle')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{t('comm.nameLabel')}</Text>
        <TextInput
          style={styles.input}
          placeholder={t('comm.namePlaceholder')}
          placeholderTextColor={c.faint}
          value={name}
          onChangeText={setName}
          maxLength={40}
        />

        <Text style={styles.label}>{t('comm.nicknameLabel')}</Text>
        <TextInput
          style={styles.input}
          placeholder={t('comm.nicknamePlaceholder')}
          placeholderTextColor={c.faint}
          value={nickname}
          onChangeText={setNickname}
          maxLength={20}
        />

        <Text style={styles.label}>{t('goal.scope')}</Text>
        <View style={styles.chips}>
          {GROUP_GOAL_KINDS.map((kind) => (
            <Pressable
              key={kind}
              style={[styles.chip, goalKind === kind && styles.chipOn]}
              onPress={() => setGoalKind(kind)}
              accessibilityRole="radio"
              accessibilityState={{ selected: goalKind === kind }}
            >
              <Text style={[styles.chipText, goalKind === kind && styles.chipTextOn]}>
                {goalScopeName(kind, locale)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.meta}>{t('goal.chapters', { n: goalChapters.toLocaleString() })}</Text>

        <Text style={styles.label}>{t('comm.daysLabel')}</Text>
        <View style={styles.chips}>
          {DAY_CHOICES.map((choice) => (
            <Pressable
              key={String(choice)}
              style={[styles.chip, days === choice && styles.chipOn]}
              onPress={() => setDays(choice)}
              accessibilityRole="radio"
              accessibilityState={{ selected: days === choice }}
            >
              <Text style={[styles.chipText, days === choice && styles.chipTextOn]}>
                {choice === null ? t('comm.daysNone') : t('goal.days', { n: choice })}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{t('comm.rankingLabel')}</Text>
        <View style={styles.chips}>
          {[true, false].map((on) => (
            <Pressable
              key={String(on)}
              style={[styles.chip, showRanking === on && styles.chipOn]}
              onPress={() => setShowRanking(on)}
              accessibilityRole="radio"
              accessibilityState={{ selected: showRanking === on }}
            >
              <Text style={[styles.chipText, showRanking === on && styles.chipTextOn]}>
                {on ? t('comm.rankingOn') : t('comm.rankingOff')}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.meta}>
          {showRanking ? t('comm.rankingOnHint') : t('comm.rankingOffHint')}
        </Text>

        {error !== null && (
          <Pressable onPress={clearError} accessibilityRole="button">
            <Text style={styles.error}>{t(error)}</Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.primary, (!ready || busy) && styles.primaryOff]}
          onPress={() => void submit()}
          disabled={!ready || busy}
        >
          {busy ? (
            <ActivityIndicator color={c.onAccent} />
          ) : (
            <Text style={styles.primaryText}>{t('comm.createButton')}</Text>
          )}
        </Pressable>

        {groups.length > 0 && <Text style={styles.hint}>{t('comm.sinceJoined')}</Text>}
      </ScrollView>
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
      paddingVertical: 12,
    },
    title: { fontSize: 17, fontWeight: '700', color: c.textSoft },
    content: { padding: 20, paddingBottom: 48 },
    label: {
      fontSize: 13,
      fontWeight: '700',
      color: c.textBody,
      marginTop: 18,
      marginBottom: 8,
    },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 14,
      fontSize: 16,
      color: c.text,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 999,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipOn: { backgroundColor: c.textSoft, borderColor: c.textSoft },
    chipText: { fontSize: 14, color: c.textBody },
    chipTextOn: { color: c.onAccent, fontWeight: '700' },
    meta: { fontSize: 13, color: c.muted, marginTop: 8 },
    error: { color: c.accent, fontSize: 13, marginTop: 16, lineHeight: 20 },
    hint: { fontSize: 12, color: c.muted, marginTop: 16, lineHeight: 18 },
    primary: {
      marginTop: 28,
      backgroundColor: c.textSoft,
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
    },
    primaryOff: { opacity: 0.4 },
    primaryText: { color: c.onAccent, fontSize: 16, fontWeight: '700' },
  });
