import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChapterDot, DotMatrix } from '../../components/DotMatrix';
import { bookName, useLocale, useT } from '../../lib/i18n';
import type { CheckUnit } from '../../lib/settings';
import { useReadingStore } from '../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { chapterSizeStep, computeChapterSizeThresholds } from '../../src/domain/dotSize';

const THRESHOLDS = computeChapterSizeThresholds(BIBLE_BOOKS);
const GENRES = BIBLE_BOOKS.reduce<string[]>((acc, b) => {
  if (!acc.includes(b.genre)) acc.push(b.genre);
  return acc;
}, []);

export default function TrackerScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { cycle, isRead, settings, setCheckUnit, setChapterUnit, flushChapterWrites } = useReadingStore();
  const byChapter = settings.checkUnit === 'chapter';

  const changeUnit = (unit: CheckUnit) => {
    setCheckUnit(unit).catch(() => Alert.alert(t('common.saveFailed')));
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>{t('tracker.title')}</Text>
        <Text style={styles.sub}>{t(byChapter ? 'tracker.subChapter' : 'tracker.subVerse', { n: cycle })}</Text>

        <View style={styles.unitBox}>
          <View style={styles.segment}>
            <Pressable
              style={[styles.segmentBtn, !byChapter && styles.segmentBtnOn]}
              onPress={() => changeUnit('verse')}
              accessibilityRole="tab"
              accessibilityState={{ selected: !byChapter }}
            >
              <Text style={[styles.segmentText, !byChapter && styles.segmentTextOn]}>{t('tracker.unitVerse')}</Text>
            </Pressable>
            <Pressable
              style={[styles.segmentBtn, byChapter && styles.segmentBtnOn]}
              onPress={() => changeUnit('chapter')}
              accessibilityRole="tab"
              accessibilityState={{ selected: byChapter }}
            >
              <Text style={[styles.segmentText, byChapter && styles.segmentTextOn]}>{t('tracker.unitChapter')}</Text>
            </Pressable>
          </View>
          {byChapter ? <Text style={styles.hint}>{t('tracker.dragHint')}</Text> : null}
        </View>

        {GENRES.map((genre) => {
          const books = BIBLE_BOOKS.filter((b) => b.genre === genre);
          const total = books.reduce((s, b) => s + b.chapterCount, 0);
          const read = books.reduce(
            (s, b) => s + b.verses.reduce((n, _v, i) => (isRead(b.order, i + 1) ? n + 1 : n), 0),
            0,
          );
          return (
            <View key={genre} style={styles.genre}>
              <View style={styles.genreHead}>
                <Text style={styles.genreTitle}>{genre}</Text>
                <Text style={styles.genreCount}>
                  {read} / {total}
                </Text>
              </View>

              {books.map((book) => {
                const dots: ChapterDot[] = book.verses.map((vc, i) => ({
                  chapter: i + 1,
                  sizeStep: chapterSizeStep(vc, THRESHOLDS),
                  fill: isRead(book.order, i + 1) ? '#111111' : null,
                }));
                const firstUnread = book.verses.findIndex((_v, i) => !isRead(book.order, i + 1)) + 1 || 1;
                return (
                  <View key={book.order} style={styles.book}>
                    <Pressable onPress={() => router.push(`/book/${book.order}/${firstUnread}`)} hitSlop={6}>
                      <Text style={styles.bookName}>{bookName(book, locale)} ›</Text>
                    </Pressable>
                    <DotMatrix
                      dots={dots}
                      onToggle={(ch) =>
                        byChapter
                          ? setChapterUnit(book.order, ch, !isRead(book.order, ch))
                          : router.push(`/book/${book.order}/${ch}`)
                      }
                      onSet={byChapter ? (ch, read) => setChapterUnit(book.order, ch, read, true) : undefined}
                      onSetEnd={byChapter ? flushChapterWrites : undefined}
                    />
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  content: { padding: 20, paddingBottom: 48 },
  h1: { fontSize: 30, fontWeight: '700', color: '#111' },
  sub: { fontSize: 14, color: '#8A8780', marginTop: 2, marginBottom: 14 },
  unitBox: { marginBottom: 18 },
  segment: { flexDirection: 'row', backgroundColor: '#EEECE6', borderRadius: 10, padding: 3 },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  segmentBtnOn: { backgroundColor: '#FFF' },
  segmentText: { fontSize: 13, fontWeight: '600', color: '#8A8780' },
  segmentTextOn: { color: '#111' },
  hint: { fontSize: 12, color: '#A8A59E', marginTop: 10, lineHeight: 18 },
  genre: { marginBottom: 26 },
  genreHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  genreTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 1, color: '#8A8780', textTransform: 'uppercase' },
  genreCount: { fontSize: 12, color: '#A8A59E' },
  book: { marginTop: 12 },
  bookName: { fontSize: 15, fontWeight: '600', color: '#222', marginBottom: 2 },
});
