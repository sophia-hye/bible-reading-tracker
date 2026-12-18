import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChapterDot, DotMatrix, useDotGridWidth } from '../components/DotMatrix';
import { NativeAdSlot } from '../components/NativeAdSlot';
import { bookName, useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import { chapterSizeStep, computeChapterSizeThresholds } from '../src/domain/dotSize';
import { allBookProgress, progressSummary } from '../src/domain/progress';
import { LAST_OT_ORDER, TOTAL_CHAPTERS } from '../src/types/bible';
import { useStyles, useColors, type Colors } from '../lib/theme';

const THRESHOLDS = computeChapterSizeThresholds(BIBLE_BOOKS);

export default function OverviewScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { entries, cycle, isRead } = useReadingStore();
  // 책 이름과 점의 왼쪽 선을 맞춘다 — 격자는 제스처 띠를 피해 가운데로 놓인다
  const gridWidth = useDotGridWidth();
  const summary = progressSummary(entries, cycle);
  const pct = Math.round((summary.read / TOTAL_CHAPTERS) * 100);
  // 66권을 한 번에 센다 - 권마다 따로 세면 기록 전체를 66번 훑는다
  const byBook = useMemo(() => allBookProgress(entries, cycle, BIBLE_BOOKS), [entries, cycle]);

  const renderBook = (book: (typeof BIBLE_BOOKS)[number]) => {
    const dots: ChapterDot[] = book.verses.map((vc, i) => ({
      chapter: i + 1,
      sizeStep: chapterSizeStep(vc, THRESHOLDS),
      fill: isRead(book.order, i + 1) ? c.text : null,
    }));
    const bp = byBook.get(book.order);
    const name = bookName(book, locale);
    const done = bp != null && bp.total > 0 && bp.read >= bp.total;
    return (
      <View key={book.order} style={[styles.book, { width: gridWidth }]}>
        {/*
          점만으로도 어느 장을 읽었는지는 보이지만 "얼마나 왔는지"는 세어야 알 수 있다.
          위 전체 진도와 같은 꼴로 적어, 두 줄을 견주어 읽을 수 있게 한다.
          다 읽은 권은 붉게 - 66줄 가운데 끝낸 권이 눈에 들어와야 한다.
        */}
        <Pressable
          style={styles.bookHead}
          onPress={() => router.push(`/book/${book.order}`)}
          hitSlop={6}
          accessibilityRole="link"
          accessibilityLabel={bp ? `${name} ${bp.read} / ${bp.total}` : name}
        >
          <Text style={styles.bookName}>{name}</Text>
          {bp != null && (
            <Text style={[styles.bookStat, done && styles.bookStatDone]}>
              {bp.read} / {bp.total} · {Math.round(bp.percent * 100)}%
            </Text>
          )}
        </Pressable>
        <DotMatrix dots={dots} onToggle={() => router.push(`/book/${book.order}`)} />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('overview.title')}</Text>
        <View style={{ width: 26 }} />
      </View>
      <View style={styles.progressWrap}>
        <Text style={styles.progressText}>
          {summary.read.toLocaleString()} / {TOTAL_CHAPTERS.toLocaleString()} · {pct}%
        </Text>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${pct}%` }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.section}>{t('home.ot')}</Text>
        {BIBLE_BOOKS.filter((b) => b.order <= LAST_OT_ORDER).map(renderBook)}
        <Text style={styles.section}>{t('home.nt')}</Text>
        {BIBLE_BOOKS.filter((b) => b.order > LAST_OT_ORDER).map(renderBook)}

        {/* 무료 사용자에게만 — 개요 화면 하단 네이티브 광고 (FR-47) */}
        <NativeAdSlot placement="overview" />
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
      paddingTop: 4,
    },
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    progressWrap: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 },
    progressText: { fontSize: 13, color: c.muted, marginBottom: 6 },
    bar: {
      height: 4,
      borderRadius: 2,
      backgroundColor: c.border,
      overflow: 'hidden',
    },
    barFill: { height: 4, borderRadius: 2, backgroundColor: c.accent },
    content: { padding: 20, paddingBottom: 48 },
    section: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
      marginTop: 16,
      marginBottom: 12,
    },
    book: { marginBottom: 14, alignSelf: 'center' },
    bookHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginBottom: 2,
    },
    bookName: { fontSize: 14, fontWeight: '600', color: c.textSoft },
    bookStat: { fontSize: 12, color: c.muted },
    bookStatDone: { color: c.accent, fontWeight: '600' },
  });
