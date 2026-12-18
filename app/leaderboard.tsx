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
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function LeaderboardScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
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
  const roster = active === null ? [] : (members[active.id] ?? []);
  const rows = leaderboard(roster);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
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

        {!ready && loading && <ActivityIndicator style={styles.spinner} color={c.muted} />}

        {ready && groups.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="trophy-outline" size={44} color={c.dim} />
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

        {/* 순위를 쓰지 않는 그룹 — 줄을 세우지 않고 오늘 읽었는지만 보여 준다.
            장 수는 서버가 주지 않는다(0015) */}
        {active !== null && !active.showRanking && (
          <>
            <Text style={styles.caption}>{t('lead.todayCaption')}</Text>
            {roster.map((m) => {
              const me = m.userId === userId;
              return (
                <View key={m.userId} style={[styles.row, me && styles.rowMe]}>
                  <Ionicons
                    name={m.readToday ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={m.readToday ? c.accent : c.dim}
                    style={styles.mark}
                  />
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{m.nickname.slice(0, 1)}</Text>
                  </View>
                  <Text style={[styles.name, me && styles.nameMe]}>
                    {me ? `${m.nickname} ${t('lead.me')}` : m.nickname}
                  </Text>
                  <Text style={[styles.ch, me && styles.nameMe]}>
                    {m.readToday ? t('comm.readToday') : t('comm.readNotYet')}
                  </Text>
                </View>
              );
            })}
            <Text style={styles.note}>{t('lead.todayNote')}</Text>
          </>
        )}

        {active !== null && active.showRanking && (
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
                    {t('lead.chapters', {
                      n: m.chaptersMonth.toLocaleString(),
                    })}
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
    errorBox: {
      backgroundColor: c.accentBg,
      borderRadius: 12,
      padding: 14,
      marginBottom: 14,
    },
    errorText: { color: c.accent, fontSize: 13, lineHeight: 20 },
    errorRetry: {
      color: c.accent,
      fontSize: 13,
      fontWeight: '700',
      marginTop: 6,
    },
    spinner: { marginTop: 24 },
    empty: { alignItems: 'center', paddingVertical: 32 },
    emptyBody: {
      fontSize: 14,
      color: c.muted,
      marginTop: 12,
      textAlign: 'center',
      lineHeight: 21,
    },
    primary: {
      marginTop: 18,
      backgroundColor: c.textSoft,
      borderRadius: 14,
      paddingHorizontal: 24,
      paddingVertical: 13,
    },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    toggle: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 18,
    },
    seg: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    segOn: { backgroundColor: c.textSoft, borderColor: c.textSoft },
    segText: { fontSize: 13, color: c.textBody },
    segTextOn: { color: c.onAccent, fontWeight: '700' },
    caption: { fontSize: 12, color: c.muted, marginBottom: 10 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: c.surface,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 8,
    },
    rowMe: { backgroundColor: c.textSoft },
    mark: { width: 20, marginRight: 2 },
    rank: { width: 20, fontSize: 14, fontWeight: '700', color: c.muted },
    rankMe: { color: c.onAccent },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontSize: 14, fontWeight: '700', color: c.textBody },
    name: { flex: 1, fontSize: 15, color: c.textSoft },
    nameMe: { color: c.onAccent },
    ch: { fontSize: 13, color: c.textBody },
    note: { fontSize: 12, color: c.faint, marginTop: 16, lineHeight: 18 },
  });
