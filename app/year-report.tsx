import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PremiumGate } from '../components/PremiumGate';
import { labelFor } from '../lib/bibleText';
import { getDriver } from '../lib/db/database';
import { bookName, useLocale, useT } from '../lib/i18n';
import { usePremiumStore } from '../lib/store/premiumStore';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import { listChapterNotes } from '../src/db/noteRepo';
import { getReadEventsInYear } from '../src/db/readingRepo';
import { isBibleVersion } from '../src/types/bible';
import { reportYears } from '../src/domain/reportYears';
import { yearReport } from '../src/domain/yearReport';

/** 몇 해 전까지 돌아볼 수 있게 할지 — 앱이 나온 해보다 앞으로는 갈 이유가 없다 */
const YEARS_BACK = 3;

export default function YearReportScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const premiumReady = usePremiumStore((s) => s.ready);
  const canYearReport = usePremiumStore((s) => s.can('yearReport'));

  const thisYear = new Date().getFullYear();
  // 앱이 없던 해는 고를 수 없다 — 기록이 없는 해를 "읽지 않은 해"로 보여 주지 않는다
  const years = useMemo(() => reportYears(thisYear, YEARS_BACK), [thisYear]);
  const [year, setYear] = useState(thisYear);

  // 한 해 분량을 매 렌더마다 세지 않는다 — 해를 바꿀 때만
  const report = useMemo(
    () => yearReport(getReadEventsInYear(getDriver(), userId, year), BIBLE_BOOKS, year),
    [userId, year],
  );
  const noteCount = useMemo(() => listChapterNotes(getDriver(), userId).length, [userId]);

  if (!premiumReady || !canYearReport) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
            <Ionicons name="chevron-back" size={26} color="#222" />
          </Pressable>
        </View>
        {premiumReady ? (
          <PremiumGate reason="yearReport" onDismiss={() => router.back()} />
        ) : (
          <ActivityIndicator style={styles.wait} color="#B91C1C" />
        )}
      </SafeAreaView>
    );
  }

  const finished = report.booksFinished
    .map((order) => BIBLE_BOOKS.find((b) => b.order === order))
    .filter((b): b is (typeof BIBLE_BOOKS)[number] => b !== undefined)
    .map((b) => bookName(b, locale));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.headTitle}>{t('year.title', { year })}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.yearRow}>
          {years.map((y) => (
            <Pressable
              key={y}
              style={[styles.yearChip, y === year && styles.yearChipOn]}
              onPress={() => setYear(y)}
              accessibilityRole="button"
              accessibilityState={{ selected: y === year }}
            >
              <Text style={[styles.yearChipText, y === year && styles.yearChipTextOn]}>{y}</Text>
            </Pressable>
          ))}
        </View>

        {report.chapters === 0 ? (
          <Text style={styles.empty}>{t('year.empty')}</Text>
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroNum}>{report.chapters}</Text>
              <Text style={styles.heroLabel}>{t('year.chapters')}</Text>
            </View>

            <View style={styles.grid}>
              <Stat label={t('year.activeDays')} value={`${report.activeDays}`} />
              <Stat label={t('year.longestStreak')} value={t('year.days', { n: report.longestStreak })} />
              <Stat label={t('year.perDay')} value={`${report.perActiveDay}`} />
              <Stat label={t('year.booksFinished')} value={`${report.booksFinished.length}`} />
            </View>

            {report.busiestMonth !== null && (
              <Row
                label={t('year.busiestMonth')}
                value={t('year.monthChapters', {
                  month: report.busiestMonth.month,
                  n: report.busiestMonth.chapters,
                })}
              />
            )}
            {report.firstDate !== null && report.lastDate !== null && (
              <Row label={t('year.span')} value={`${report.firstDate} ~ ${report.lastDate}`} />
            )}
            {noteCount > 0 && <Row label={t('year.notes')} value={`${noteCount}`} />}

            {report.byVersion.length > 0 && (
              <View style={styles.block}>
                <Text style={styles.blockTitle}>{t('year.byVersion')}</Text>
                {report.byVersion.map((share) => (
                  <Row
                    key={share.version}
                    // 저장값이 아는 역본이 아니면 코드를 그대로 보여 준다 — 빈 줄보다 낫다
                    label={isBibleVersion(share.version) ? labelFor(share.version) : share.version}
                    value={t('year.chaptersN', { n: share.chapters })}
                  />
                ))}
              </View>
            )}

            {finished.length > 0 && (
              <View style={styles.block}>
                <Text style={styles.blockTitle}>{t('year.finishedList')}</Text>
                <Text style={styles.books}>{finished.join(' · ')}</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  wait: { marginTop: 40 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  yearRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  yearChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E7E4DC',
    backgroundColor: '#FFFFFF',
  },
  yearChipOn: { backgroundColor: '#B91C1C', borderColor: '#B91C1C' },
  yearChipText: { fontSize: 13, fontWeight: '600', color: '#8A8780' },
  yearChipTextOn: { color: '#FFFFFF' },
  empty: { marginTop: 40, textAlign: 'center', fontSize: 14, color: '#8A8780', lineHeight: 21 },
  hero: { alignItems: 'center', paddingVertical: 24 },
  heroNum: { fontSize: 56, fontWeight: '800', color: '#B91C1C' },
  heroLabel: { fontSize: 14, color: '#8A8780', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  statBox: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E4DC',
    paddingVertical: 16,
    alignItems: 'center',
  },
  statValue: { fontSize: 22, fontWeight: '700', color: '#111' },
  statLabel: { fontSize: 12, color: '#8A8780', marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F2F0EB',
  },
  rowLabel: { fontSize: 14, color: '#555' },
  rowValue: { fontSize: 14, fontWeight: '600', color: '#222' },
  block: { marginTop: 22 },
  blockTitle: { fontSize: 13, fontWeight: '700', color: '#8A8780', marginBottom: 4 },
  books: { fontSize: 14, color: '#222', lineHeight: 22, marginTop: 6 },
});
