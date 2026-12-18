// 함께 읽는 그룹 (FR-69). 멤버 진행은 "그룹에 들어온 뒤" 읽은 장으로만 센다.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookProgressBar } from '../../components/BookProgressBar';
import { goalScopeName, useLocale, useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { useReadingStore } from '../../lib/store/readingStore';
import { isSupabaseConfigured } from '../../lib/supabase';
import { formatInviteCode, inviteUrl } from '../../src/domain/inviteCode';
import { groupMemberProgress } from '../../src/domain/groupProgress';
import { latestJoin, newMemberIds } from '../../src/domain/newMembers';
import { readSeenJoin, writeSeenJoin } from '../../src/services/seenMembers';
import { asyncKeyValue } from '../../lib/asyncKeyValue';
import { useStyles, useColors, type Colors } from '../../lib/theme';

function Avatar({ name }: { name: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{name.slice(0, 1)}</Text>
    </View>
  );
}

export default function CommunityScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const userId = useReadingStore((s) => s.userId);
  const signedIn = userId !== 'local';
  const canCreate = usePremiumStore((s) => s.can('groupCreate'));
  // 판정이 끝나기 전에는 자물쇠를 걸지 않는다 — 산 사람에게 잠깐 잠긴 것처럼 보이면 안 된다
  const premiumReady = usePremiumStore((s) => s.ready);
  const createLocked = premiumReady && !canCreate;
  const t = useT();
  const locale = useLocale();
  const {
    ready,
    loading,
    error,
    groups,
    activeId,
    members,
    posts,
    load,
    selectGroup,
    leaveGroup,
    hidden,
    setBlock,
  } = useCommunityStore();

  // 화면에 들어올 때마다 서버에 묻는다 — 그룹 숫자는 남들과 함께 보는 것이라
  // 어제의 값을 오늘의 것처럼 보여 주면 안 된다
  useFocusEffect(
    useCallback(() => {
      if (signedIn) void load();
    }, [signedIn, load]),
  );

  const startGroup = () => {
    // 만들기만 프리미엄이다. 잠겼으면 왜 잠겼는지 먼저 말하고, 보러 갈지는 고르게 한다 —
    // 누르자마자 상품 화면으로 보내면 무엇을 누른 것인지 모른 채 끌려간 기분이 된다
    if (createLocked) {
      Alert.alert(t('premium.lockedTitle'), t('premium.lockedGroupCreate'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('comm.lockedSee'),
          onPress: () => router.push({ pathname: '/premium', params: { reason: 'groupCreate' } }),
        },
      ]);
      return;
    }
    router.push('/group/new');
  };

  if (!isSupabaseConfigured || !signedIn) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.gate}>
          <Ionicons name="people-outline" size={48} color={c.dim} />
          <Text style={styles.gateTitle}>{t('comm.gateTitle')}</Text>
          <Text style={styles.gateSub}>
            {isSupabaseConfigured ? t('comm.gateSignedOut') : t('comm.gateNoServer')}
          </Text>
          {isSupabaseConfigured && (
            <Pressable style={styles.primary} onPress={() => router.push('/auth')}>
              <Text style={styles.primaryText}>{t('more.login')}</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const active = groups.find((g) => g.id === activeId) ?? null;
  const roster = active === null ? [] : (members[active.id] ?? []);

  // 차단한 사람은 명단에서 지우지 않는다 - 사람 수가 어긋나고 풀 자리가 없어진다.
  // 대신 표시를 붙이고 메뉴에서 풀 수 있게 한다(0021_block.sql)
  const blockedIds = new Set(
    [...hidden].filter((key) => key.startsWith('user:')).map((key) => key.slice(5)),
  );
  const rows = active === null ? [] : groupMemberProgress(roster, active.goalChapters);

  // 새로 들어온 사람 — 지난번에 본 자리보다 뒤에 들어온 사람에게 표를 붙인다.
  // 적어 두는 자리는 화면을 떠날 때 옮긴다. 보자마자 옮기면 표가 뜨자마자 사라진다
  const [seenJoin, setSeenJoin] = useState<string>('');
  const pending = useRef<{ groupId: string; latest: string } | null>(null);

  useEffect(() => {
    if (active === null) return;
    let alive = true;
    void readSeenJoin(asyncKeyValue, active.id).then((seen) => {
      if (alive) setSeenJoin(seen);
    });
    return () => {
      alive = false;
    };
  }, [active?.id]);

  // 그룹을 바꾸거나 화면을 떠날 때 옮길 자리를 들고 있는다.
  // 렌더 중에 ref를 건드리지 않는다 - 버려지는 렌더가 있을 수 있다
  const markGroupId = active?.id ?? null;
  const latest = latestJoin(roster);
  useEffect(() => {
    pending.current = markGroupId === null ? null : { groupId: markGroupId, latest };
  }, [markGroupId, latest]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        const mark = pending.current;
        if (mark !== null) void writeSeenJoin(asyncKeyValue, mark.groupId, mark.latest);
      };
    }, []),
  );

  const freshIds = active === null ? [] : newMemberIds(roster, seenJoin, userId);
  const fresh = new Set(freshIds);
  // 합계는 서버가 센 것을 쓴다. 순위를 쓰지 않는 그룹에서는 구성원 장 수가 오지 않으므로
  // 앱에서 다시 더할 수 없다 — 같은 셈을 두 곳에 두지 않는 편이 낫기도 하다
  const totals =
    active === null ? null : { read: active.readChapters, total: active.totalChapters };
  const pct =
    totals === null || totals.total <= 0 ? 0 : Math.round((totals.read / totals.total) * 100);

  const invite = () => {
    if (active === null) return;
    const code = formatInviteCode(active.inviteCode);
    void Share.share({
      message: t('comm.inviteMessage', {
        name: active.name,
        code,
        link: inviteUrl(active.inviteCode),
      }),
    });
  };

  const confirmLeave = () => {
    if (active === null) return;
    const group = active;
    // 나가도 내 기도제목은 남는다. 모르고 나가지 않도록 알려 주고, 지울 길도 같이 준다
    const mine = (posts[group.id] ?? []).filter((p) => p.authorId === userId).length;
    const body =
      mine === 0
        ? t('comm.leaveBody')
        : `${t('comm.leaveBody')}\n\n${t('comm.leavePrayers', { n: mine })}`;
    Alert.alert(t('comm.leaveTitle'), body, [
      { text: t('common.cancel'), style: 'cancel' as const },
      ...(mine === 0
        ? []
        : [{ text: t('comm.leaveSeePrayers'), onPress: () => router.push('/prayer') }]),
      {
        text: t('comm.leaveConfirm'),
        style: 'destructive' as const,
        onPress: () => void leaveGroup(group.id),
      },
    ]);
  };

  /**
   * 명단에서 사람을 누르면 뜬다 - 지금은 신고뿐이다 (FR-38).
   *
   * 내 줄에는 뜨지 않는다. 방장이라고 더 보이는 것도 없다 - 그룹 관리자 검토 화면은
   * 아직 없고, 신고는 운영자가 받는다(0020_report.sql).
   */
  const memberMenu = (memberId: string, nickname: string) => {
    if (memberId === userId) return;
    Alert.alert(nickname, undefined, [
      {
        text: t('report.titleUser'),
        onPress: () =>
          router.push({
            pathname: '/report',
            params: { target: 'user', id: memberId, author: memberId, who: nickname },
          }),
      },
      {
        text: blockedIds.has(memberId) ? t('block.unblock') : t('block.block'),
        style: blockedIds.has(memberId) ? 'default' : 'destructive',
        onPress: () => {
          if (blockedIds.has(memberId)) {
            void setBlock(memberId, false);
            return;
          }
          Alert.alert(t('block.blockTitle', { who: nickname }), t('block.blockBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('block.block'),
              style: 'destructive',
              onPress: () => void setBlock(memberId, true),
            },
          ]);
        },
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>{t('comm.title')}</Text>

        {error !== null && (
          <Pressable style={styles.errorBox} onPress={() => void load()} accessibilityRole="button">
            <Text style={styles.errorText}>{t(error)}</Text>
            <Text style={styles.errorRetry}>{t('comm.retry')}</Text>
          </Pressable>
        )}

        {!ready && loading && <ActivityIndicator style={styles.spinner} color={c.muted} />}

        {ready && groups.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="people-circle-outline" size={44} color={c.dim} />
            <Text style={styles.emptyTitle}>{t('comm.empty')}</Text>
            <Text style={styles.emptyBody}>{t('comm.emptyBody')}</Text>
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

        {active !== null && totals !== null && (
          <>
            <Text style={styles.groupName}>{active.name}</Text>
            <Text style={styles.code}>
              {t('comm.inviteCode', {
                code: formatInviteCode(active.inviteCode),
              })}
            </Text>

            <View style={styles.card}>
              <Text style={styles.cardKicker}>
                {t('comm.groupKicker', {
                  goal: goalScopeName(active.goalKind, locale),
                })}
              </Text>
              <View style={styles.cardRow}>
                <Text style={styles.cardPct}>{pct}%</Text>
                <Text style={styles.cardCount}>
                  {t('comm.groupChapters', {
                    read: totals.read.toLocaleString(),
                    total: totals.total.toLocaleString(),
                  })}
                </Text>
              </View>
              <View style={styles.cardBar}>
                <View style={[styles.cardBarFill, { width: `${pct}%` }]} />
              </View>
            </View>

            <Text style={styles.section}>{t('comm.members', { n: active.memberCount })}</Text>
            {freshIds.length > 0 && (
              <Text style={styles.welcome}>
                {t('comm.memberNewNotice', { n: freshIds.length })}
              </Text>
            )}
            {rows.map((m) => (
              <Pressable
                key={m.userId}
                style={styles.member}
                onPress={() => memberMenu(m.userId, m.nickname)}
                accessibilityRole="button"
                accessibilityHint={t('report.memberHint')}
              >
                <Avatar name={m.nickname} />
                <View style={styles.memberBody}>
                  <View style={styles.memberTop}>
                    <View style={styles.memberNameRow}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {m.nickname}
                        {m.role === 'owner' ? ` · ${t('comm.owner')}` : ''}
                      </Text>
                      {fresh.has(m.userId) && (
                        <Text style={styles.freshTag}>{t('comm.memberNew')}</Text>
                      )}
                      {blockedIds.has(m.userId) && (
                        <Text style={styles.blockedTag}>{t('block.tag')}</Text>
                      )}
                    </View>
                    {active.showRanking && (
                      <Text style={styles.memberPct}>{Math.round(m.percent * 100)}%</Text>
                    )}
                  </View>
                  {active.showRanking ? (
                    <>
                      <BookProgressBar percent={m.percent} />
                      <Text style={styles.memberMeta}>
                        {t('comm.memberMeta', {
                          n: m.chapters.toLocaleString(),
                          streak: m.streak,
                        })}
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.memberMeta, m.readToday && styles.memberRead]}>
                      {m.readToday ? t('comm.readToday') : t('comm.readNotYet')}
                    </Text>
                  )}
                </View>
              </Pressable>
            ))}
            <Text style={styles.hint}>{t('comm.sinceJoined')}</Text>

            <Pressable style={styles.invite} onPress={invite}>
              <Text style={styles.inviteText}>{t('comm.inviteShare')}</Text>
            </Pressable>
          </>
        )}

        <View style={styles.actions}>
          <Pressable
            style={styles.action}
            onPress={startGroup}
            accessibilityRole="button"
            accessibilityState={{ disabled: createLocked }}
            accessibilityLabel={
              createLocked ? `${t('comm.create')} · ${t('premium.lockedTitle')}` : t('comm.create')
            }
          >
            <Ionicons
              name="add-circle-outline"
              size={20}
              color={createLocked ? c.dim : c.muted}
              style={{ width: 28 }}
            />
            <Text style={[styles.actionText, createLocked && styles.actionLocked]}>
              {t('comm.create')}
            </Text>
            <Ionicons
              name={createLocked ? 'lock-closed' : 'chevron-forward'}
              size={16}
              color={c.dim}
            />
          </Pressable>
          <Pressable style={styles.action} onPress={() => router.push('/group/join')}>
            <Ionicons name="key-outline" size={20} color={c.muted} style={{ width: 28 }} />
            <Text style={styles.actionText}>{t('comm.join')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
        </View>

        <View style={styles.links}>
          {[
            {
              icon: 'trophy-outline' as const,
              label: t('comm.leaderboard'),
              href: '/leaderboard',
            },
            {
              icon: 'flame-outline' as const,
              label: t('comm.challenges'),
              href: '/challenges',
            },
            {
              icon: 'hand-left-outline' as const,
              label: t('comm.prayers'),
              href: '/prayer',
            },
            // 내 QT는 탭에 있고, 여기는 그룹이 나눈 QT다 (app/group-qt.tsx)
            {
              icon: 'leaf-outline' as const,
              label: t('comm.qtShared'),
              href: '/group-qt',
            },
          ].map((l) => (
            <Pressable key={l.href} style={styles.linkRow} onPress={() => router.push(l.href)}>
              <Ionicons name={l.icon} size={20} color={c.muted} style={{ width: 28 }} />
              <Text style={styles.linkText}>{l.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.dim} />
            </Pressable>
          ))}
        </View>

        {active !== null && (
          <Pressable style={styles.leave} onPress={confirmLeave}>
            <Text style={styles.leaveText}>{t('comm.leave')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingBottom: 48 },
    h1: {
      fontSize: 22,
      fontWeight: '800',
      color: c.textSoft,
      marginBottom: 14,
    },
    gate: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
    },
    gateTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: c.textSoft,
      marginTop: 14,
    },
    gateSub: {
      fontSize: 14,
      color: c.muted,
      marginTop: 8,
      textAlign: 'center',
      lineHeight: 21,
    },
    primary: {
      marginTop: 20,
      backgroundColor: c.textSoft,
      borderRadius: 14,
      paddingHorizontal: 28,
      paddingVertical: 14,
    },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    spinner: { marginTop: 24 },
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
    empty: { alignItems: 'center', paddingVertical: 28 },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: c.textSoft,
      marginTop: 12,
    },
    emptyBody: {
      fontSize: 14,
      color: c.muted,
      marginTop: 6,
      textAlign: 'center',
      lineHeight: 21,
    },
    switcher: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    switchChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    switchChipOn: { backgroundColor: c.textSoft, borderColor: c.textSoft },
    switchText: { fontSize: 13, color: c.textBody },
    switchTextOn: { color: c.onAccent, fontWeight: '700' },
    groupName: { fontSize: 17, fontWeight: '700', color: c.textSoft },
    code: { fontSize: 13, color: c.muted, marginTop: 4, letterSpacing: 1 },
    card: {
      backgroundColor: c.surface,
      borderRadius: 16,
      padding: 18,
      marginTop: 14,
    },
    cardKicker: { fontSize: 12, color: c.muted },
    cardRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 10,
      marginTop: 6,
    },
    cardPct: { fontSize: 30, fontWeight: '800', color: c.textSoft },
    cardCount: { fontSize: 13, color: c.textBody, paddingBottom: 6 },
    cardBar: {
      height: 8,
      backgroundColor: c.surfaceAlt,
      borderRadius: 4,
      marginTop: 12,
      overflow: 'hidden',
    },
    cardBarFill: { height: 8, backgroundColor: c.textSoft, borderRadius: 4 },
    section: {
      fontSize: 13,
      fontWeight: '700',
      color: c.textBody,
      marginTop: 24,
      marginBottom: 10,
    },
    member: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 14,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontSize: 15, fontWeight: '700', color: c.textBody },
    memberBody: { flex: 1 },
    memberTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    memberNameRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
    memberName: { fontSize: 14, color: c.textSoft, fontWeight: '600', flexShrink: 1 },
    memberPct: { fontSize: 13, color: c.muted },
    memberMeta: { fontSize: 11, color: c.faint, marginTop: 4 },
    actionLocked: { color: c.muted },
    freshTag: {
      fontSize: 11,
      fontWeight: '700',
      color: c.bg,
      backgroundColor: c.accent,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      overflow: 'hidden',
      marginLeft: 6,
    },
    blockedTag: {
      fontSize: 11,
      fontWeight: '700',
      color: c.muted,
      backgroundColor: c.surfaceAlt,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      overflow: 'hidden',
    },
    welcome: { fontSize: 13, color: c.accent, marginBottom: 10, lineHeight: 19 },
    memberRead: { color: c.accent, fontWeight: '700' },
    hint: { fontSize: 12, color: c.faint, marginTop: 2, lineHeight: 18 },
    invite: {
      marginTop: 18,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.textSoft,
      paddingVertical: 14,
      alignItems: 'center',
    },
    inviteText: { fontSize: 15, fontWeight: '700', color: c.textSoft },
    actions: {
      marginTop: 24,
      backgroundColor: c.surface,
      borderRadius: 16,
      overflow: 'hidden',
    },
    action: { flexDirection: 'row', alignItems: 'center', padding: 16 },
    actionText: { flex: 1, fontSize: 15, color: c.textSoft },
    links: {
      marginTop: 16,
      backgroundColor: c.surface,
      borderRadius: 16,
      overflow: 'hidden',
    },
    linkRow: { flexDirection: 'row', alignItems: 'center', padding: 16 },
    linkText: { flex: 1, fontSize: 15, color: c.textSoft },
    leave: { marginTop: 28, alignItems: 'center', paddingVertical: 12 },
    leaveText: { fontSize: 14, color: c.accent },
  });
