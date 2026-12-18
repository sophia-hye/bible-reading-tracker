// 신고 화면 (FR-38).
//
// 사유를 고르고 한 줄 적어 보낸다. 알림창 대신 제 화면을 준 이유: 사유가 일곱이라
// 알림창 단추로는 담기지 않고, 신고는 잘못 누르면 곤란한 일이라 무엇을 보내는지
// 보이는 자리에서 확인하고 눌러야 한다.
//
// 보낸 뒤에는 그 글을 이 기기에서 감춘다(communityStore.hidden). 차단은 아니다 -
// Apple 1.2가 요구하는 차단은 따로 만들어야 한다.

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
import { useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useColors, useStyles, type Colors } from '../lib/theme';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  reportLabelKey,
  type ReportReason,
  type ReportTarget,
} from '../src/domain/report';

export default function ReportScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const { report, setBlock, withdrawReport, busy } = useCommunityStore();
  const params = useLocalSearchParams<{
    target?: string;
    id?: string;
    author?: string;
    who?: string;
  }>();

  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  // 신고하는 사람은 대개 그 사람을 더 보고 싶지 않다. 두 화면을 오가게 하지 않는다
  const [alsoBlock, setAlsoBlock] = useState(false);

  const target = (params.target ?? 'post') as ReportTarget;
  const targetId = params.id ?? '';
  const authorId = params.author ?? '';
  const who = params.who ?? '';

  const send = () => {
    if (reason === null || targetId === '' || authorId === '') return;
    void report({ target, targetId, authorId, reason, note }).then(async (ok) => {
      if (!ok) return;
      // 차단이 실패해도 신고는 들어갔다 - 신고가 됐다는 말을 거두지 않는다
      if (alsoBlock) await setBlock(authorId, true);
      // 처리 상태를 보여 주지 않는다고 미리 말한다 - 기다리다 또 신고하지 않도록.
      // 되돌리기를 그 자리에 둔다 - 잘못 눌렀다는 것은 대개 보낸 직후에 깨닫는다
      Alert.alert(t('report.doneTitle'), t('report.doneBody'), [
        {
          text: t('report.withdraw'),
          style: 'cancel',
          onPress: () => {
            void withdrawReport(target, targetId);
            if (alsoBlock) void setBlock(authorId, false);
            router.back();
          },
        },
        { text: t('common.ok'), onPress: () => router.back() },
      ]);
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>
          {target === 'user' ? t('report.titleUser') : t('report.titleContent')}
        </Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.lead}>
          {who === '' ? t('report.lead') : t('report.leadWho', { who })}
        </Text>

        <Text style={styles.label}>{t('report.reasonLabel')}</Text>
        {REPORT_REASONS.map((r) => (
          <Pressable
            key={r}
            style={[styles.reason, reason === r && styles.reasonOn]}
            onPress={() => setReason(r)}
            accessibilityRole="radio"
            accessibilityState={{ selected: reason === r }}
          >
            <Ionicons
              name={reason === r ? 'radio-button-on' : 'radio-button-off'}
              size={19}
              color={reason === r ? c.accent : c.dim}
            />
            <Text style={[styles.reasonText, reason === r && styles.reasonTextOn]}>
              {t(reportLabelKey(r))}
            </Text>
          </Pressable>
        ))}

        <Text style={styles.label}>{t('report.noteLabel')}</Text>
        <TextInput
          style={styles.note}
          value={note}
          onChangeText={setNote}
          placeholder={t('report.notePlaceholder')}
          placeholderTextColor={c.dim}
          multiline
          maxLength={REPORT_NOTE_MAX}
          textAlignVertical="top"
        />

        <Pressable
          style={styles.alsoBlock}
          onPress={() => setAlsoBlock(!alsoBlock)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: alsoBlock }}
        >
          <Ionicons
            name={alsoBlock ? 'checkbox' : 'square-outline'}
            size={21}
            color={alsoBlock ? c.accent : c.dim}
          />
          <Text style={styles.alsoBlockText}>{t('report.alsoBlock')}</Text>
        </Pressable>

        <Text style={styles.hint}>{t('report.hint')}</Text>

        <Pressable
          style={[styles.send, (reason === null || busy) && styles.sendOff]}
          onPress={send}
          disabled={reason === null || busy}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.onAccent} />
          ) : (
            <Text style={styles.sendText}>{t('report.send')}</Text>
          )}
        </Pressable>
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
    lead: { fontSize: 14, color: c.muted, lineHeight: 21 },
    label: {
      fontSize: 12,
      fontWeight: '700',
      color: c.faint,
      marginTop: 24,
      marginBottom: 8,
    },
    reason: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      marginBottom: 8,
    },
    reasonOn: { borderColor: c.accent },
    reasonText: { fontSize: 15, color: c.textBody, flex: 1 },
    reasonTextOn: { color: c.text, fontWeight: '600' },
    note: {
      minHeight: 110,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      padding: 14,
      fontSize: 15,
      color: c.textBody,
      lineHeight: 22,
    },
    alsoBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 20,
      paddingVertical: 4,
    },
    alsoBlockText: { fontSize: 15, color: c.textBody, flex: 1 },
    hint: { fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
    send: {
      marginTop: 24,
      backgroundColor: c.accent,
      borderRadius: 12,
      paddingVertical: 15,
      alignItems: 'center',
    },
    sendOff: { opacity: 0.4 },
    sendText: { fontSize: 16, fontWeight: '700', color: c.onAccent },
  });
