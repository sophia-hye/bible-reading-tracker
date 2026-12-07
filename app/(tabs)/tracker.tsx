import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookDotRow } from '../../components/BookDotRow';
import { useLocale, useT } from '../../lib/i18n';
import type { CheckUnit } from '../../lib/settings';
import { useReadingStore } from '../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';

const GENRES = BIBLE_BOOKS.reduce<string[]>((acc, b) => {
  if (!acc.includes(b.genre)) acc.push(b.genre);
  return acc;
}, []);

function countRead(mask: string): number {
  let read = 0;
  for (const flag of mask) if (flag === '1') read += 1;
  return read;
}

export default function TrackerScreen() {
  const t = useT();
  const locale = useLocale();
  const { cycle, isRead, readKeys, settings, setCheckUnit } = useReadingStore();
  const byChapter = settings.checkUnit === 'chapter';

  // 책별 읽음 상태를 문자열 하나로 — 상태가 바뀐 책만 다시 그리게 하는 열쇠(BookDotRow)
  const masks = useMemo(() => {
    const map = new Map<number, string>();
    for (const book of BIBLE_BOOKS) {
      let mask = '';
      for (let chapter = 1; chapter <= book.chapterCount; chapter += 1) {
        mask += isRead(book.order, chapter) ? '1' : '0';
      }
      map.set(book.order, mask);
    }
    return map;
    // readKeys가 바뀔 때만 다시 센다 (isRead는 그 Set을 읽는다)
  }, [readKeys, isRead]);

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
          const total = books.reduce((sum, b) => sum + b.chapterCount, 0);
          const read = books.reduce((sum, b) => sum + countRead(masks.get(b.order) ?? ''), 0);
          return (
            <View key={genre} style={styles.genre}>
              <View style={styles.genreHead}>
                <Text style={styles.genreTitle}>{genre}</Text>
                <Text style={styles.genreCount}>
                  {read} / {total}
                </Text>
              </View>

              {books.map((book) => (
                <BookDotRow
                  key={book.order}
                  book={book}
                  readMask={masks.get(book.order) ?? ''}
                  byChapter={byChapter}
                  locale={locale}
                />
              ))}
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
});
