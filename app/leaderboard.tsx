// 그룹 리더보드 (FR-70). 이번 달 읽은 장으로 줄을 세운다 —
// 누적으로 세우면 늦게 들어온 사람은 영원히 꼴찌다.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useReadingStore } from '../lib/store/readingStore';
import { leaderboard } from '../src/domain/groupProgress';

export default function LeaderboardScreen() {
  const router = useRouter();
  const t = useT();
  const userId = useReadingStore((s) => s.userId);
  const { ready, loading, error, groups, activeId, members, load, selectGroup } =
    useCommunityStore();

  useFocusEffect(
    useCallback(() => {
      if (userId !== 'local') void load();
    }, [userId, load]),
  );

  const active = groups.find((g) => g.id === activeId) ?? null;
  const rows = active === null ? [] : leaderboard(members[active.id] ?? []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.title}>{t('lead.title')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {error !== null && (
          <Pressable style={styles.errorBox} onPress={() => void load()} accessibilityRole="button">
            <Text style={styles.errorText}>{t(error)}</Text>
            <Text style={styles.errorRetry}>{t('comm.retry')}</Text>
          </Pressable>
        )}

        {!ready && loading && <ActivityIndicator style={styles.spinner} color="#8A8780" />}

        {ready && groups.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="trophy-outline" size={44} color="#C4C0B8" />
            <Text style={styles.emptyBody}>{t('lead.empty')}</Text>
            <Pressable style={styles.primary} onPress={() => router.push('/group/join')}>
              <Text style={styles.primaryText}>{t('comm.join')}</Text>
            </Pressable>
          </View>
        )}

        {groups.length > 1 && (
          <>
            <Text style={styles.caption}>{t('lead.myGroups')}</Text>
            <View style={styles.toggle}>
              {groups.map((g) => (
                <Pressable
                  key={g.id}
                  style={[styles.seg, g.id === activeId && styles.segOn]}
                  onPress={() => void selectGroup(g.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: g.id === activeId }}
                >
                  <Text style={[styles.segText, g.id === activeId && styles.segTextOn]}>
                    {g.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {active !== null && (
          <>
            <Text style={styles.caption}>{t('lead.caption')}</Text>
            {rows.map((m) => {
              const me = m.userId === userId;
              return (
                <View key={m.userId} style={[styles.row, me && styles.rowMe]}>
                  <Text style={[styles.rank, me && styles.rankMe]}>{m.rank}</Text>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{m.nickname.slice(0, 1)}</Text>
                  </View>
                  <Text style={[styles.name, me && styles.nameMe]}>
                    {me ? `${m.nickname} ${t('lead.me')}` : m.nickname}
                  </Text>
                  <Text style={[styles.ch, me && styles.nameMe]}>
                    {t('lead.chapters', { n: m.chaptersMonth.toLocaleString() })}
                  </Text>
                </View>
              );
            })}
            <Text style={styles.note}>{t('lead.note')}</Text>
          </>
        )}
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
  errorBox: { backgroundColor: '#FDECEC', borderRadius: 12, padding: 14, marginBottom: 14 },
  errorText: { color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  errorRetry: { color: '#B91C1C', fontSize: 13, fontWeight: '700', marginTop: 6 },
  spinner: { marginTop: 24 },
  empty: { alignItems: 'center', paddingVertical: 32 },
  emptyBody: {
    fontSize: 14,
    color: '#8A8780',
    marginTop: 12,
    textAlign: 'center',
    lineHeight: 21,
  },
  primary: {
    marginTop: 18,
    backgroundColor: '#222',
    borderRadius: 14,
    paddingHorizontal: 24,
    paddingVertical: 13,
  },
  primaryText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  toggle: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  seg: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E3DE',
  },
  segOn: { backgroundColor: '#222', borderColor: '#222' },
  segText: { fontSize: 13, color: '#55524C' },
  segTextOn: { color: '#FFF', fontWeight: '700' },
  caption: { fontSize: 12, color: '#8A8780', marginBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  rowMe: { backgroundColor: '#222' },
  rank: { width: 20, fontSize: 14, fontWeight: '700', color: '#8A8780' },
  rankMe: { color: '#FFF' },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFEDE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 14, fontWeight: '700', color: '#55524C' },
  name: { flex: 1, fontSize: 15, color: '#222' },
  nameMe: { color: '#FFF' },
  ch: { fontSize: 13, color: '#55524C' },
  note: { fontSize: 12, color: '#A8A59E', marginTop: 16, lineHeight: 18 },
});
