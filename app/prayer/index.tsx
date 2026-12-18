// 그룹 기도제목 (FR-33). 명단 밑에 쌓지 않고 제 화면을 준다 — 여럿이 올리면 금세 길어진다.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { useReadingStore } from '../../lib/store/readingStore';
import { useStyles, useColors, type Colors } from '../../lib/theme';
import { PrayerCard } from '../../components/PrayerCard';

export default function PrayerListScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const userId = useReadingStore((s) => s.userId);
  const {
    ready,
    loading,
    error,
    groups,
    activeId,
    posts,
    load,
    selectGroup,
    pray,
    answerPost,
    deletePost,
    hidden,
    setBlock,
  } = useCommunityStore();

  useFocusEffect(
    useCallback(() => {
      if (userId !== 'local') void load();
    }, [userId, load]),
  );

  const active = groups.find((g) => g.id === activeId) ?? null;
  // 신고해서 감춘 글과 사람은 걸러 낸다 - 신고하고도 계속 보인다면 신고한 보람이 없다
  const rows = (active === null ? [] : (posts[active.id] ?? [])).filter(
    (post) => !hidden.has(`post:${post.id}`) && !hidden.has(`user:${post.authorId}`),
  );

  // 내 글에만 뜬다 — 응답 표시와 지우기는 올린 사람 몫이다
  const postMenu = (postId: string, answered: boolean) => {
    if (active === null) return;
    Alert.alert(t('comm.prayers'), undefined, [
      {
        text: answered ? t('comm.prayerUnmarkAnswered') : t('comm.prayerMarkAnswered'),
        onPress: () => void answerPost(active.id, postId, !answered),
      },
      {
        text: t('comm.prayerDelete'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('comm.prayerDelete'), t('comm.prayerDeleteBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('comm.prayerDelete'),
              style: 'destructive',
              onPress: () => void deletePost(active.id, postId),
            },
          ]),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  /**
   * 남이 쓴 글에 뜬다 - 신고와 사람 신고.
   *
   * 스토어가 요구하는 것이다(FR-38). 누를 자리가 없으면 "앱 안에서 신고할 수 있어야
   * 한다"를 못 지킨다 - 메일로 받겠다는 것으로는 안 된다.
   */
  const otherMenu = (postId: string, authorId: string, who: string) => {
    Alert.alert(t('comm.prayers'), undefined, [
      {
        text: t('report.titleContent'),
        onPress: () =>
          router.push({
            pathname: '/report',
            params: { target: 'post', id: postId, author: authorId, who },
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
        onPress: () => confirmBlock(authorId, who),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  /**
   * 차단은 되돌릴 수 있지만 한 번 묻는다 - 그 사람 글이 통째로 사라지고 그쪽도
   * 내 글을 못 보게 되는, 눈에 크게 보이는 변화이기 때문이다.
   */
  const confirmBlock = (authorId: string, who: string) => {
    Alert.alert(t('block.blockTitle', { who }), t('block.blockBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('block.block'),
        style: 'destructive',
        onPress: () => void setBlock(authorId, true),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('comm.prayers')}</Text>
        {active === null ? (
          <View style={{ width: 26 }} />
        ) : (
          <Pressable
            onPress={() => router.push({ pathname: '/prayer/new', params: { group: active.id } })}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('comm.prayerNew')}
          >
            <Ionicons name="add" size={26} color={c.accent} />
          </Pressable>
        )}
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
            <Ionicons name="hand-left-outline" size={44} color={c.dim} />
            <Text style={styles.emptyBody}>{t('comm.prayerNeedGroup')}</Text>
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

        {active !== null && rows.length === 0 && (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t('comm.prayersEmpty')}</Text>
            <Text style={styles.emptyBody}>{t('comm.prayersEmptySub')}</Text>
          </View>
        )}

        {active !== null &&
          rows.map((post) => (
            <PrayerCard
              key={post.id}
              post={post}
              mine={post.authorId === userId}
              onPray={(on) => void pray(active.id, post.id, on)}
              onMenu={
                post.authorId === userId
                  ? () => postMenu(post.id, post.answeredOn !== null)
                  : () =>
                      otherMenu(
                        post.id,
                        post.authorId,
                        post.authorNickname ?? t('comm.prayerAuthorLeft'),
                      )
              }
            />
          ))}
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
    errorBox: { backgroundColor: c.accentBg, borderRadius: 12, padding: 14, marginBottom: 14 },
    errorText: { color: c.accent, fontSize: 13, lineHeight: 20 },
    errorRetry: { color: c.accent, fontSize: 13, fontWeight: '700', marginTop: 6 },
    spinner: { marginTop: 24 },
    empty: { alignItems: 'center', paddingVertical: 32 },
    emptyCard: { backgroundColor: c.surface, borderRadius: 16, padding: 18 },
    emptyTitle: { fontSize: 15, fontWeight: '700', color: c.textSoft },
    emptyBody: { fontSize: 14, color: c.muted, marginTop: 8, textAlign: 'center', lineHeight: 21 },
    primary: {
      marginTop: 18,
      backgroundColor: c.textSoft,
      paddingHorizontal: 22,
      paddingVertical: 12,
      borderRadius: 24,
    },
    primaryText: { color: c.bg, fontWeight: '700', fontSize: 15 },
    switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    switchChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: c.surfaceAlt,
    },
    switchChipOn: { backgroundColor: c.textSoft },
    switchText: { fontSize: 13, color: c.muted, fontWeight: '600' },
    switchTextOn: { color: c.bg },
  });
