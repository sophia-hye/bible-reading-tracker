import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../lib/i18n';
import { useStyles, useColors, type Colors } from '../lib/theme';

/** 어떤 프리미엄 기능 앞에서 막혔는가 — 오타를 타입으로 막는다 */
export type GateReason = 'verseUnit' | 'customGoal' | 'notes' | 'yearReport';

const REASON_TEXT: Record<GateReason, string> = {
  verseUnit: 'premium.lockedVerseUnit',
  customGoal: 'premium.lockedCustomGoal',
  notes: 'premium.lockedNotes',
  yearReport: 'premium.lockedYearReport',
};

interface Props {
  /** 왜 막혔는지. 무엇이 무료로 남는지까지 말해 준다 */
  reason: GateReason;
  /** 닫기 동작. 없으면 "나중에" 버튼을 숨긴다 */
  onDismiss?: () => void;
}

/**
 * 프리미엄 기능 앞에 세우는 안내 카드 (FR-49).
 *
 * 막기만 하지 않고 "무엇이 그대로 무료인지"를 함께 말한다 — 신앙 앱에서 말씀과
 * 통독 체크가 유료가 된 것처럼 읽히면 그 오해가 가장 큰 손해다.
 */
export function PremiumGate({ reason, onDismiss }: Props) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();

  return (
    <View style={styles.card}>
      <Ionicons name="lock-closed-outline" size={28} color={c.accent} />
      <Text style={styles.title}>{t('premium.lockedTitle')}</Text>
      <Text style={styles.body}>{t(REASON_TEXT[reason])}</Text>
      <Pressable
        style={styles.cta}
        onPress={() => router.push({ pathname: '/premium', params: { reason } })}
        accessibilityRole="button"
      >
        <Text style={styles.ctaText}>{t('premium.see')}</Text>
      </Pressable>
      {onDismiss !== undefined && (
        <Pressable style={styles.later} onPress={onDismiss} accessibilityRole="button">
          <Text style={styles.laterText}>{t('premium.later')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    card: {
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 24,
      margin: 20,
    },
    title: { fontSize: 17, fontWeight: '700', color: c.text, marginTop: 12 },
    body: {
      fontSize: 14,
      color: c.textBody,
      marginTop: 8,
      lineHeight: 21,
      textAlign: 'center',
    },
    cta: {
      marginTop: 20,
      backgroundColor: c.accent,
      borderRadius: 10,
      paddingHorizontal: 24,
      paddingVertical: 12,
    },
    ctaText: { fontSize: 15, fontWeight: '700', color: c.onAccent },
    later: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 16 },
    laterText: { fontSize: 14, color: c.muted },
  });
