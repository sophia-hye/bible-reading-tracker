// 신고한 글 (FR-38).
//
// 신고할 수 있다면 거두는 자리도 있어야 한다 - 잘못 눌렀거나 오해였던 신고를 되돌릴
// 길이 없으면 신고 단추를 누르는 일 자체가 부담이 된다. 차단은 풀 수 있는데 신고만
// 못 거두면 어긋나기도 한다.
//
// 목록이 꼭 있어야 하는 이유: 신고한 글은 서버가 걸러 내므로(0022) 그 글이 있던
// 자리로 되돌아갈 수 없다. 여기가 유일한 길이다.
//
// 본문은 신고 당시의 사본이다. 글쓴이가 지운 뒤에도 무엇을 신고한 것인지 보여야
// 거둘지 말지 판단할 수 있다.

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
import { useLocale, useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useColors, useStyles, type Colors } from '../lib/theme';
import { formatDay } from '../src/domain/clockText';
import { reportLabelKey, type ReportReason } from '../src/domain/report';

export default function ReportsScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const reports = useCommunityStore((s) => s.reports);
  const loading = useCommunityStore((s) => s.loading);
  const busy = useCommunityStore((s) => s.busy);
  const withdrawReport = useCommunityStore((s) => s.withdrawReport);
  const loadReports = useCommunityStore((s) => s.loadReports);

  useFocusEffect(
    useCallback(() => {
      void loadReports();
    }, [loadReports]),
  );

  const withdraw = (target: 'post' | 'qt' | 'user', targetId: string) => {
    Alert.alert(t('report.withdrawTitle'), t('report.withdrawBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('report.withdraw'),
        onPress: () => void withdrawReport(target, targetId),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('report.listTitle')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {reports === null && loading && (
          <ActivityIndicator style={styles.spinner} color={c.muted} />
        )}

        {reports !== null && reports.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="flag-outline" size={44} color={c.dim} />
            <Text style={styles.emptyBody}>{t('report.listEmpty')}</Text>
          </View>
        )}

        {reports !== null && reports.length > 0 && (
          <>
            <Text style={styles.lead}>{t('report.listLead')}</Text>
            {reports.map((item) => (
              <View key={`${item.target}:${item.targetId}`} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.who} numberOfLines={1}>
                    {item.authorNickname ?? t('comm.leftMember')}
                    {item.target === 'user' ? ` · ${t('report.targetUser')}` : ''}
                  </Text>
                  <Text style={styles.when}>{formatDay(new Date(item.reportedAt), locale)}</Text>
                </View>

                <Text style={styles.reason}>{t(reportLabelKey(item.reason as ReportReason))}</Text>

                {item.snapshot !== '' && (
                  <Text style={styles.snapshot} numberOfLines={3}>
                    {item.snapshot}
                  </Text>
                )}

                <Pressable
                  style={styles.undo}
                  onPress={() => withdraw(item.target, item.targetId)}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.undoText}>{t('report.withdraw')}</Text>
                </Pressable>
              </View>
            ))}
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
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
    spinner: { marginTop: 40 },
    lead: { fontSize: 13, color: c.muted, lineHeight: 20, marginBottom: 16 },
    empty: { alignItems: 'center', marginTop: 72, paddingHorizontal: 24 },
    emptyBody: { fontSize: 14, color: c.muted, marginTop: 12, textAlign: 'center', lineHeight: 21 },
    card: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      padding: 16,
      marginBottom: 8,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    who: { fontSize: 14, fontWeight: '600', color: c.text, flex: 1 },
    when: { fontSize: 12, color: c.muted, marginLeft: 8 },
    reason: { fontSize: 13, color: c.accent, fontWeight: '600', marginTop: 6 },
    snapshot: {
      fontSize: 13,
      color: c.muted,
      lineHeight: 20,
      marginTop: 8,
      paddingLeft: 10,
      borderLeftWidth: 2,
      borderLeftColor: c.border,
    },
    undo: { marginTop: 12, alignSelf: 'flex-start' },
    undoText: { fontSize: 13, fontWeight: '600', color: c.textBody },
  });
