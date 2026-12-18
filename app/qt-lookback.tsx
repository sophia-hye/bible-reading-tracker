import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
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
import { getDriver } from '../lib/db/database';
import { qtPdfLabels, shareQtPdf } from '../lib/qtPdf';
import { useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../lib/theme';
import { listQtEntries, type QtEntry } from '../src/db/qtRepo';
import { formatDay, formatMonth } from '../src/domain/clockText';
import { qtHeading } from '../src/domain/qt';
import { groupQtByMonth, sameDayInPastYears } from '../src/domain/qtList';
import type { UiLocale } from '../src/domain/uiLocale';

/** 돌아보기 줄의 머리글 길이 — 목록보다 짧다, 여기는 곁들이는 자리다 */
const HEADING_MAX = 34;

/**
 * 돌아보기 — 쌓인 QT를 다루는 자리 (FR-30, 계획 2.62).
 *
 * QT는 거의 지우지 않아서 한 해에 365편이 쌓인다. 그 더미는 짐이 아니라 이 앱에서
 * 제일 값진 것이고, 여기가 그것을 쓰는 자리다: 지난 해 오늘을 되짚고, 한 해치를
 * 글자로 내보낸다.
 *
 * 프리미엄이다. 열 편일 때는 쓸 일이 없고 삼백 편이 되면 꼭 필요해지는 기능이라,
 * 오래 쓴 사람이 자연스럽게 닿는다. **나누기는 프리미엄이 아니다** — 그룹에 올리는 것은
 * 주는 행동이고, 주는 쪽에 요금을 매기면 그룹 안이 돈 낸 사람과 아닌 사람으로 갈린다.
 * 받을 곳은 내가 쓴 것을 가져가고 되짚는 쪽이다(아무도 빼앗기지 않는다).
 *
 * 잠금은 들어오기 전 QT 탭의 자물쇠가 건다. 여기까지 왔으면 프리미엄이다.
 */
export default function QtLookBackScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const [entries, setEntries] = useState<QtEntry[]>([]);
  const [busyYear, setBusyYear] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setEntries(listQtEntries(getDriver(), userId));
    }, [userId]),
  );

  const today = new Date().toISOString().slice(0, 10);
  const pastYears = useMemo(() => sameDayInPastYears(entries, today), [entries, today]);

  /** 해마다 몇 편을 썼나 — 내보낼 범위를 고르는 자리이자 그 자체로 돌아보기다 */
  const byYear = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      const year = e.qtOn.slice(0, 4);
      counts.set(year, (counts.get(year) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [entries]);

  /**
   * 한 해치를 PDF로 내보낸다.
   *
   * 글자로 쏟던 것을 종이로 바꿨다 - 일곱 칸을 이름표째 늘어놓으면 한 편만도 길고,
   * 한 해치는 붙여 넣을 자리조차 없다. 종이는 길이가 문제가 되지 않는다(넘기면 된다).
   *
   * 틀은 src/domain/qtHtml.ts에 있다. 앱의 밝은 팔레트를 그대로 써서 종이도 같은
   * 앱으로 보이게 했다.
   */
  const exportYear = (year: string) => {
    const rows = entries.filter((e) => e.qtOn.startsWith(year));
    if (rows.length === 0) {
      Alert.alert(t('qt.exportEmpty'));
      return;
    }
    setBusyYear(year);
    const pages = groupQtByMonth(rows).flatMap((section) =>
      section.data.map((e) => ({
        ...e,
        dayLabel: formatDay(new Date(`${e.qtOn}T12:00:00Z`), locale),
        monthLabel: formatMonth(section.month, locale),
      })),
    );
    void shareQtPdf({
      entries: pages,
      labels: qtPdfLabels(t, locale, t('qt.exportTitle', { year, n: rows.length })),
      dialogTitle: t('qt.exportTitle', { year, n: rows.length }),
    })
      .catch(() => Alert.alert(t('qt.exportFailed')))
      .finally(() => setBusyYear(null));
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.head}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('qt.back')}
        >
          <Ionicons name="chevron-back" size={24} color={c.text} />
        </Pressable>
        <Text style={styles.h1}>{t('qt.lookBack')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* ── 지난 해 오늘 ── */}
        <Text style={styles.sectionTitle}>{t('qt.pastYears')}</Text>
        {pastYears.length === 0 ? (
          <Text style={styles.quiet}>{t('qt.pastYearsEmpty')}</Text>
        ) : (
          pastYears.map((e) => (
            <Pressable
              key={e.qtOn}
              style={styles.row}
              onPress={() => router.push(`/qt/${e.qtOn}`)}
              accessibilityRole="button"
            >
              <View style={styles.rowLine}>
                <Text style={styles.rowDay}>{yearsAgo(e.qtOn, today, t, locale)}</Text>
                <Text style={styles.rowHeading} numberOfLines={2}>
                  {qtHeading(e, HEADING_MAX) === '' ? t('qt.untitled') : qtHeading(e, HEADING_MAX)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.dim} />
            </Pressable>
          ))
        )}

        {/* ── 내보내기 ── */}
        <Text style={[styles.sectionTitle, styles.spaced]}>{t('qt.export')}</Text>
        <Text style={styles.quiet}>{t('qt.exportBody')}</Text>
        {byYear.length === 0 ? (
          <Text style={styles.quiet}>{t('qt.exportEmpty')}</Text>
        ) : (
          byYear.map(([year, count]) => (
            <Pressable
              key={year}
              style={styles.row}
              onPress={() => exportYear(year)}
              disabled={busyYear !== null}
              accessibilityRole="button"
              accessibilityLabel={t('qt.exportYear', { year })}
            >
              <View style={styles.rowLine}>
                <Text style={styles.rowHeading}>{t('qt.exportYear', { year })}</Text>
                <Text style={styles.rowDay}>{t('qt.monthCount', { n: count })}</Text>
              </View>
              {busyYear === year ? (
                <ActivityIndicator size="small" color={c.muted} />
              ) : (
                <Ionicons name="document-text-outline" size={17} color={c.muted} />
              )}
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** '작년 오늘' · '2년 전 오늘' — 해를 세어 말로 바꾼다 */
function yearsAgo(
  qtOn: string,
  today: string,
  t: (key: string, vars?: Record<string, string | number>) => string,
  locale: UiLocale,
): string {
  const gap = Number(today.slice(0, 4)) - Number(qtOn.slice(0, 4));
  if (gap === 1) return t('qt.lastYearToday');
  if (gap > 1) return t('qt.yearsAgoToday', { n: gap });
  return formatDay(new Date(`${qtOn}T12:00:00Z`), locale);
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 8,
    },
    h1: { fontSize: 20, fontWeight: '700', color: c.text },
    content: { paddingHorizontal: 20, paddingBottom: 48 },
    sectionTitle: { fontSize: 13, fontWeight: '700', color: c.muted, marginBottom: 8 },
    spaced: { marginTop: 30 },
    quiet: { fontSize: 13, color: c.dim, lineHeight: 20, marginBottom: 10 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 14,
      marginBottom: 10,
    },
    rowLine: { flex: 1, gap: 3 },
    rowDay: { fontSize: 12, fontWeight: '600', color: c.muted },
    rowHeading: { flex: 1, fontSize: 15, fontWeight: '600', color: c.text },
  });
