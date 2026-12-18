import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChapterDot, DotMatrix } from '../../../components/DotMatrix';
import { bookName, useLocale, useT } from '../../../lib/i18n';
import { usePremiumStore } from '../../../lib/store/premiumStore';
import { useReadingStore } from '../../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../../src/data/bibleData';
import { depthToInkStep } from '../../../src/domain/cycle';
import { chapterSizeStep, computeChapterSizeThresholds } from '../../../src/domain/dotSize';
import { useStyles, useColors, type Colors } from '../../../lib/theme';

const THRESHOLDS = computeChapterSizeThresholds(BIBLE_BOOKS);
// 잉크 농도 램프: index = inkStep(0..4). 0 = 미독(null), 1→4 = 옅은→짙은 잉크
function inkRamp(c: Colors): (string | null)[] {
  return [null, c.faint, c.muted, c.textBody, c.text];
}

type Mode = 'current' | 'cumulative';

export default function BookDetailScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const canVerseUnit = usePremiumStore((s) => s.can('verseUnit'));
  const { order } = useLocalSearchParams<{ order: string }>();
  const bookOrder = Number(order);
  const book = BIBLE_BOOKS.find((b) => b.order === bookOrder);
  const { isRead, depthOf, maxDepth } = useReadingStore();
  const locale = useLocale();
  const [mode, setMode] = useState<Mode>('current');

  if (!book) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>{t('bookx.missing')}</Text>
      </SafeAreaView>
    );
  }

  const readCount = book.verses.reduce((n, _v, i) => (isRead(book.order, i + 1) ? n + 1 : n), 0);

  const dots: ChapterDot[] = book.verses.map((verseCount, i) => {
    const chapter = i + 1;
    const sizeStep = chapterSizeStep(verseCount, THRESHOLDS);
    let fill: string | null;
    if (mode === 'current') {
      fill = isRead(book.order, chapter) ? c.text : null;
    } else {
      const step = depthToInkStep(depthOf(book.order, chapter), maxDepth, 4);
      fill = inkRamp(c)[step] ?? null;
    }
    return { chapter, sizeStep, fill };
  });

  const onDotPress = (chapter: number) => {
    // 장을 누르면 그 장의 절 트래커(절 그리드)로 진입
    router.push(`/book/${book.order}/${chapter}`);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{bookName(book, locale)}</Text>
        <Pressable
          onPress={() => {
            const firstUnread = book.verses.findIndex((_v, i) => !isRead(book.order, i + 1)) + 1;
            router.push(`/reader/${book.order}/${firstUnread || 1}`);
          }}
          hitSlop={10}
        >
          <Ionicons name="book-outline" size={22} color={c.accent} />
        </Pressable>
      </View>
      <Text style={styles.count}>
        {t('bookx.count', {
          tracker: canVerseUnit ? t('bookx.verseTracker') : t('bookx.chapterTracker'),
          read: readCount,
          total: book.chapterCount,
        })}
      </Text>

      <View style={styles.toggle}>
        <Pressable
          style={[styles.segment, mode === 'current' && styles.segmentOn]}
          onPress={() => setMode('current')}
        >
          <Text style={[styles.segmentText, mode === 'current' && styles.segmentTextOn]}>
            {t('bookx.currentCycle')}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segment, mode === 'cumulative' && styles.segmentOn]}
          onPress={() => setMode('cumulative')}
        >
          <Text style={[styles.segmentText, mode === 'cumulative' && styles.segmentTextOn]}>
            {t('bookx.cumulative')}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <DotMatrix
          title={t('bookx.matrixTitle', {
            book: bookName(book, locale),
            n: book.chapterCount,
          })}
          dots={dots}
          onToggle={onDotPress}
        />

        {mode === 'cumulative' && (
          <View style={styles.legend}>
            <Text style={styles.legendLabel}>{t('bookx.legendLow')}</Text>
            {inkRamp(c)
              .slice(1)
              .map((ink, i) => (
                <View key={i} style={[styles.legendDot, { backgroundColor: ink as string }]} />
              ))}
            <Text style={styles.legendLabel}>{t('bookx.legendHigh')}</Text>
          </View>
        )}

        <Text style={styles.hint}>
          {canVerseUnit ? t('bookx.hintVerse') : t('bookx.hintChapter')}
        </Text>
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
    count: {
      textAlign: 'center',
      fontSize: 13,
      color: c.muted,
      marginTop: 2,
      marginBottom: 10,
    },
    toggle: {
      flexDirection: 'row',
      marginHorizontal: 20,
      backgroundColor: c.surfaceAlt,
      borderRadius: 10,
      padding: 3,
    },
    segment: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 8,
      alignItems: 'center',
    },
    segmentOn: { backgroundColor: c.surface },
    segmentText: { fontSize: 13, color: c.muted, fontWeight: '600' },
    segmentTextOn: { color: c.text },
    verseToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginHorizontal: 20,
      marginTop: 12,
    },
    verseToggleText: { fontSize: 13, color: c.accent, fontWeight: '600' },
    content: { padding: 20 },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 4,
    },
    legendLabel: { fontSize: 11, color: c.faint },
    legendDot: { width: 12, height: 12, borderRadius: 6 },
    hint: { fontSize: 12, color: c.faint, marginTop: 12 },
    missing: { padding: 24, fontSize: 16, color: c.muted },
  });
