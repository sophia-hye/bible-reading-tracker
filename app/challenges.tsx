// 그룹 챌린지 (FR-71). 참여한 그 시점의 누적을 기준선으로 박고, 그 뒤로 읽은 장만 센다.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goalScopeName, useLocale, useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import { buildReadingStat } from '../src/domain/readingStat';
import { challengeProgress } from '../src/domain/challengeProgress';
import { CHALLENGE_PRESETS, goalChaptersFor } from '../src/domain/group';

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function ChallengesScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const dayCounts = useReadingStore((s) => s.dayCounts);
  const {
    ready,
    loading,
    busy,
    error,
    groups,
    activeId,
    challenges,
    load,
    selectGroup,
    createChallenge,
    joinChallenge,
  } = useCommunityStore();

  useFocusEffect(
    useCallback(() => {
      if (userId !== 'local') void load();
    }, [userId, load]),
  );

  const today = todayISO();
  // 내 진행은 내 기기가 더 잘 안다 — 서버에 올린 요약이 아니라 지금 값으로 그린다
  const myChapters = buildReadingStat(dayCounts, 0, today).chaptersTotal;
  const active = groups.find((g) => g.id === activeId) ?? null;
  const rows = active === null ? [] : (challenges[active.id] ?? []);

  const open = (presetKey: string, goalKind: string, days: number) => {
    if (active === null) return;
    void createChallenge({
      groupId: active.id,
      title: t(`chal.${presetKey}`),
      preset: presetKey,
      targetChapters: goalChaptersFor(goalKind, BIBLE_BOOKS),
      days,
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.title}>{t('chal.title')}</Text>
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
            <Ionicons name="flame-outline" size={44} color="#C4C0B8" />
            <Text style={styles.emptyBody}>{t('chal.needGroup')}</Text>
            <Pressable style={styles.primary} onPress={() => router.push('/group/join')}>
              <Text style={styles.primaryText}>{t('comm.join')}</Text>
            </Pressable>
          </View>
        )}

        {groups.length > 1 && (
          <View style={styles.switcher}>
            {groups.map((g) => (
              <Pressable
                key={g.id}
                style={[styles.switchChip, g.id === activeId && styles.switchChipOn]}
                onPress={() => void selectGroup(g.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: g.id === activeId }}
              >
                <Text style={[styles.switchText, g.id === activeId && styles.switchTextOn]}>
                  {g.name}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {active !== null && (
          <>
            <Text style={styles.section}>{t('chal.active')}</Text>
            {rows.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>{t('chal.empty')}</Text>
                <Text style={styles.emptyBody}>{t('chal.emptyBody')}</Text>
              </View>
            )}
            {rows.map((c) => {
              const view = challengeProgress(
                {
                  targetChapters: c.targetChapters,
                  days: c.days,
                  startedOn: c.startedOn,
                  startChapters: c.startChapters,
                },
                myChapters,
                today,
              );
              const pct = Math.round(view.percent * 100);
              return (
                <View key={c.id} style={styles.card}>
                  <Text style={styles.cardKicker}>
                    {c.title} · {t('chal.membersCount', { n: c.memberCount })}
                  </Text>
                  <Text style={styles.cardTitle}>
                    {t('chal.day', { n: view.dayIndex, total: c.days })}
                  </Text>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                  {c.joined ? (
                    <>
                      <Text style={styles.cardMeta}>
                        {t('chal.progress', {
                          read: view.read.toLocaleString(),
                          target: view.target.toLocaleString(),
                        })}
                        {' · '}
                        {view.daysLeft > 0 ? t('chal.left', { n: view.daysLeft }) : t('chal.over')}
                      </Text>
                      <Text style={styles.cardState}>
                        {view.done
                          ? t('chal.done')
                          : `${t('chal.perDay', { n: view.perDay })} · ${
                              view.onTrack ? t('chal.onTrack') : t('chal.behind')
                            }`}
                      </Text>
                    </>
                  ) : (
                    <Pressable
                      style={styles.join}
                      onPress={() => void joinChallenge(c.id, active.id)}
                      disabled={busy}
                    >
                      <Text style={styles.joinText}>{t('chal.joinButton')}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
            <Text style={styles.hint}>{t('chal.sinceJoined')}</Text>

            <Text style={styles.section}>{t('chal.new')}</Text>
            {CHALLENGE_PRESETS.map((preset) => (
              <View key={preset.key} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{t(`chal.${preset.key}`)}</Text>
                  <Text style={styles.rowSub}>
                    {t('chal.presetMeta', {
                      days: preset.days,
                      chapters: goalChaptersFor(preset.goalKind, BIBLE_BOOKS).toLocaleString(),
                    })}
                    {' · '}
                    {goalScopeName(preset.goalKind, locale)}
                  </Text>
                </View>
                <Pressable
                  style={styles.join}
                  onPress={() => open(preset.key, preset.goalKind, preset.days)}
                  disabled={busy}
                >
                  <Text style={styles.joinText}>{t('chal.new')}</Text>
                </Pressable>
              </View>
            ))}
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
  emptyCard: { backgroundColor: '#FFF', borderRadius: 16, padding: 18 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#222' },
  emptyBody: {
    fontSize: 14,
    color: '#8A8780',
    marginTop: 8,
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
  switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  switchChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E5E3DE',
  },
  switchChipOn: { backgroundColor: '#222', borderColor: '#222' },
  switchText: { fontSize: 13, color: '#55524C' },
  switchTextOn: { color: '#FFF', fontWeight: '700' },
  section: { fontSize: 13, fontWeight: '700', color: '#55524C', marginTop: 22, marginBottom: 10 },
  card: { backgroundColor: '#FFF', borderRadius: 16, padding: 18, marginBottom: 10 },
  cardKicker: { fontSize: 12, color: '#8A8780' },
  cardTitle: { fontSize: 18, fontWeight: '800', color: '#222', marginTop: 4 },
  bar: {
    height: 8,
    backgroundColor: '#EFEDE8',
    borderRadius: 4,
    marginTop: 12,
    overflow: 'hidden',
  },
  barFill: { height: 8, backgroundColor: '#222', borderRadius: 4 },
  cardMeta: { fontSize: 13, color: '#55524C', marginTop: 10 },
  cardState: { fontSize: 12, color: '#8A8780', marginTop: 4 },
  hint: { fontSize: 12, color: '#A8A59E', marginTop: 4, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 8,
  },
  rowTitle: { fontSize: 15, color: '#222', fontWeight: '600' },
  rowSub: { fontSize: 12, color: '#8A8780', marginTop: 4 },
  join: {
    marginTop: 12,
    backgroundColor: '#222',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  joinText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
});
