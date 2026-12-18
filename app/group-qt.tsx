import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale, useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useReadingStore } from '../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../lib/theme';
import { formatDay } from '../src/domain/clockText';
import type { UiLocale } from '../src/domain/uiLocale';
import { sharedQtSections, type SharedQt } from '../src/domain/sharedQt';

/**
 * 그룹에 올라온 QT (FR-30).
 *
 * 내 QT 탭(app/(tabs)/qt.tsx)과 다른 자리다. 저기는 내가 쓴 글이고 여기는 그룹이 나눈 글이다.
 * 기도제목(app/prayer/index.tsx)과 같은 결로 그룹 화면 아래 링크에서 들어온다.
 *
 * 중보 단추가 없다 - 묵상은 기도를 부탁하는 글이 아니다. 댓글도 아직 없다(FR-35).
 */
export default function GroupQtScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const activeId = useCommunityStore((s) => s.activeId);
  const qtByGroup = useCommunityStore((s) => s.qt);
  const loading = useCommunityStore((s) => s.loading);
  const hidden = useCommunityStore((s) => s.hidden);
  const setBlock = useCommunityStore((s) => s.setBlock);
  const error = useCommunityStore((s) => s.error);
  const loadGroupQt = useCommunityStore((s) => s.loadGroupQt);
  const userId = useReadingStore((s) => s.userId);

  const rows = activeId === null ? [] : (qtByGroup[activeId] ?? []);
  // 신고해서 감춘 글과 사람은 걸러 낸다 (기도제목과 같은 결)
  const shown = rows.filter(
    (qt) => !hidden.has(`post:${qt.id}`) && !hidden.has(`user:${qt.authorId}`),
  );

  // 들어올 때마다 다시 읽는다 - 다른 사람이 그 사이에 올렸을 수 있다
  useFocusEffect(
    useCallback(() => {
      if (activeId !== null) void loadGroupQt(activeId);
    }, [activeId, loadGroupQt]),
  );

  /** 남이 나눈 QT에 뜬다 - 스토어가 요구하는 앱 안의 신고 수단이다 (FR-38) */
  const reportMenu = (qtId: string, authorId: string, nickname: string | null) => {
    const who = nickname ?? t('comm.leftMember');
    Alert.alert(t('comm.qt'), undefined, [
      {
        text: t('report.titleContent'),
        onPress: () =>
          router.push({
            pathname: '/report',
            params: { target: 'qt', id: qtId, author: authorId, who },
          }),
      },
      {
        text: t('report.titleUser'),
        onPress: () =>
          router.push({
            pathname: '/report',
            params: { target: 'user', id: authorId, author: authorId, who },
          }),
      },
      {
        text: t('block.block'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('block.blockTitle', { who }), t('block.blockBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('block.block'),
              style: 'destructive',
              onPress: () => void setBlock(authorId, true),
            },
          ]),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('comm.qtShared')}</Text>
        <View style={{ width: 26 }} />
      </View>

      {error !== null && <Text style={styles.error}>{t(error)}</Text>}

      {loading && shown.length === 0 ? (
        <ActivityIndicator style={styles.spinner} color={c.accent} />
      ) : shown.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t('comm.qtEmpty')}</Text>
          <Text style={styles.emptyBody}>{t('comm.qtEmptyBody')}</Text>
          <Pressable style={styles.writeBtn} onPress={() => router.push('/qt')}>
            <Text style={styles.writeText}>{t('comm.qtWriteMine')}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <QtCard
              qt={item}
              mine={item.authorId === userId}
              locale={locale}
              onReport={
                item.authorId === userId
                  ? undefined
                  : () => reportMenu(item.id, item.authorId, item.authorNickname)
              }
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * QT 한 편. 머리글은 글쓴이와 날짜, 그 아래 구절과 제목, 그 아래 적힌 칸들.
 *
 * 접지 않고 다 편다 - 묵상은 훑는 글이 아니라 읽는 글이다. 긴 글 몇 편이 스크롤에
 * 길게 늘어지는 편이, 한 줄로 접혀서 아무도 안 여는 것보다 낫다.
 */
function QtCard({
  qt,
  mine,
  locale,
  onReport,
}: {
  qt: SharedQt;
  mine: boolean;
  locale: UiLocale;
  /** 남의 글일 때만 준다 */
  onReport?: () => void;
}) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const sections = sharedQtSections(qt);
  const day = qt.qtOn !== null ? formatDay(new Date(`${qt.qtOn}T12:00:00Z`), locale) : '';

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.author}>
          {qt.authorNickname ?? t('comm.leftMember')}
          {mine ? ` · ${t('comm.qtMine')}` : ''}
        </Text>
        {day !== '' && <Text style={styles.day}>{day}</Text>}
        {onReport !== undefined && (
          <Pressable
            onPress={onReport}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('report.titleContent')}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>

      {qt.verseRef !== '' && <Text style={styles.verse}>{qt.verseRef}</Text>}
      {qt.title !== '' && <Text style={styles.cardTitle}>{qt.title}</Text>}

      {sections.map((s) => (
        <View key={s.labelKey} style={styles.section}>
          <Text style={styles.label}>{t(s.labelKey)}</Text>
          <Text style={styles.text}>{s.text}</Text>
        </View>
      ))}
    </View>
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
      paddingTop: 4,
      paddingBottom: 8,
    },
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    error: { paddingHorizontal: 20, paddingBottom: 8, fontSize: 13, color: c.accent },
    spinner: { marginTop: 40 },
    empty: { paddingHorizontal: 32, paddingTop: 60, alignItems: 'center', gap: 8 },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: c.text },
    emptyBody: { fontSize: 14, color: c.muted, textAlign: 'center', lineHeight: 21 },
    writeBtn: {
      marginTop: 10,
      paddingVertical: 11,
      paddingHorizontal: 20,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    writeText: { fontSize: 14, fontWeight: '700', color: c.accent },
    list: { padding: 20, paddingBottom: 60, gap: 14 },
    card: {
      padding: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    cardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    author: { fontSize: 13, fontWeight: '700', color: c.textBody },
    day: { fontSize: 12, color: c.muted },
    verse: { fontSize: 12, fontWeight: '700', color: c.accent, marginBottom: 2 },
    cardTitle: { fontSize: 17, fontWeight: '700', color: c.text, marginBottom: 4 },
    section: { marginTop: 10 },
    label: { fontSize: 12, fontWeight: '700', color: c.muted, marginBottom: 3 },
    text: { fontSize: 15, lineHeight: 23, color: c.text },
  });
