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
import { usePremiumStore } from '../../lib/store/premiumStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { formatInviteCode } from '../../src/domain/inviteCode';
import { GROUP_GOAL_KINDS, goalChaptersFor } from '../../src/domain/group';

const DAY_CHOICES: readonly (number | null)[] = [null, 30, 90, 180, 365];

export default function NewGroupScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const canCreate = usePremiumStore((s) => s.can('groupCreate'));
  const { busy, error, createGroup, clearError, groups } = useCommunityStore();

  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [goalKind, setGoalKind] = useState<string>('whole');
  const [days, setDays] = useState<number | null>(null);

  const goalChapters = goalChaptersFor(goalKind, BIBLE_BOOKS);
  const ready = name.trim().length > 0 && nickname.trim().length > 0;

  // 프리미엄이 아니면 막는 대신 무엇이 무료로 남는지 보여 주는 화면으로 보낸다.
  // 그리는 중에 옮기면 React가 경고하므로 효과에서 옮긴다 — 부르는 쪽도 먼저 막는다
  useEffect(() => {
    if (!canCreate) router.replace({ pathname: '/premium', params: { reason: 'groupCreate' } });
  }, [canCreate, router]);

  const submit = async () => {
    clearError();
    const id = await createGroup({
      name: name.trim(),
      nickname: nickname.trim(),
      goalKind,
      goalChapters,
      goalDays: days,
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
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.title}>{t('comm.newTitle')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>{t('comm.nameLabel')}</Text>
        <TextInput
          style={styles.input}
          placeholder={t('comm.namePlaceholder')}
          placeholderTextColor="#A8A59E"
          value={name}
          onChangeText={setName}
          maxLength={40}
        />

        <Text style={styles.label}>{t('comm.nicknameLabel')}</Text>
        <TextInput
          style={styles.input}
          placeholder={t('comm.nicknamePlaceholder')}
          placeholderTextColor="#A8A59E"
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
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.primaryText}>{t('comm.createButton')}</Text>
          )}
        </Pressable>

        {groups.length > 0 && <Text style={styles.hint}>{t('comm.sinceJoined')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 17, fontWeight: '700', color: '#222' },
  content: { padding: 20, paddingBottom: 48 },
  label: { fontSize: 13, fontWeight: '700', color: '#55524C', marginTop: 18, marginBottom: 8 },
  input: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E3DE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: '#111',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E3DE',
  },
  chipOn: { backgroundColor: '#222', borderColor: '#222' },
  chipText: { fontSize: 14, color: '#55524C' },
  chipTextOn: { color: '#FFF', fontWeight: '700' },
  meta: { fontSize: 13, color: '#8A8780', marginTop: 8 },
  error: { color: '#B91C1C', fontSize: 13, marginTop: 16, lineHeight: 20 },
  hint: { fontSize: 12, color: '#8A8780', marginTop: 16, lineHeight: 18 },
  primary: {
    marginTop: 28,
    backgroundColor: '#222',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryOff: { opacity: 0.4 },
  primaryText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});
