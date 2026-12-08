import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookDotRow, type RangeStart } from '../../components/BookDotRow';
import { labelFor } from '../../lib/bibleText';
import { useLocale, useT } from '../../lib/i18n';
import type { CheckUnit } from '../../lib/settings';
import { usePremiumStore } from '../../lib/store/premiumStore';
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
  const router = useRouter();
  const locale = useLocale();
  const { cycle, isRead, readKeys, settings, version, setCheckUnit } = useReadingStore();
  const canVerseUnit = usePremiumStore((s) => s.can('verseUnit'));
  // 절 단위는 프리미엄이다(FR-42·49). 고른 값을 덮어쓰지 않고 판정만 덮어 — 구독하면
  // 예전에 고른 단위가 그대로 돌아온다.
  const byChapter = settings.checkUnit === 'chapter' || !canVerseUnit;
  // 범위 선택 모드 — 끌지 않고 두 번 눌러 범위를 적용한다(화면을 떠나면 꺼진다)
  const [rangeMode, setRangeMode] = useState(false);
  // 잡아 둔 시작 점은 트래커 전체에서 하나다 — 책마다 따로 쥐면 다른 책에 남은 점이
  // 나중에 잊은 범위를 적용한다(해제라면 그 장들의 절 기록까지 지운다)
  const [range, setRange] = useState<RangeStart | null>(null);

  const toggleRangeMode = () => {
    setRangeMode((on) => !on);
    setRange(null);
  };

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
    if (unit === 'verse' && !canVerseUnit) {
      router.push({ pathname: '/premium', params: { reason: 'verseUnit' } });
      return;
    }
    // 절 단위에서는 점을 눌러 절 그리드로 들어간다 — 잡아 둔 범위는 뜻을 잃는다
    setRange(null);
    setCheckUnit(unit).catch(() => Alert.alert(t('common.saveFailed')));
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>{t('tracker.title')}</Text>
        <Text style={styles.sub}>{t(byChapter ? 'tracker.subChapter' : 'tracker.subVerse', { n: cycle })}</Text>
        {/* 읽음 기록은 역본별이다 — 어느 역본의 진도를 보고 있는지 밝힌다 */}
        <Text style={styles.versionNote}>{t('tracker.versionNote', { version: labelFor(version) })}</Text>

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
          {byChapter ? (
            <>
              <Pressable
                style={[styles.rangeBtn, rangeMode && styles.rangeBtnOn]}
                onPress={toggleRangeMode}
                accessibilityRole="switch"
                accessibilityState={{ checked: rangeMode }}
              >
                <Text style={[styles.rangeBtnText, rangeMode && styles.rangeBtnTextOn]}>
                  {t('tracker.rangeMode')}
                </Text>
              </Pressable>
              <Text style={styles.hint}>{t(rangeMode ? 'tracker.rangeHint' : 'tracker.dragHint')}</Text>
            </>
          ) : null}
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
                  rangeMode={rangeMode}
                  pending={range?.book === book.order ? range.position : null}
                  setRange={setRange}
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
  // 역본 안내는 바로 윗줄에 붙고, 좌우 여백은 content(padding 20)가 이미 준다 —
  // 여기서 marginHorizontal을 또 주면 이 한 줄만 안쪽으로 밀려 보인다
  sub: { fontSize: 14, color: '#8A8780', marginTop: 2 },
  versionNote: { fontSize: 12, color: '#8A8780', marginTop: 4, marginBottom: 14 },
  unitBox: { marginBottom: 18 },
  segment: { flexDirection: 'row', backgroundColor: '#EEECE6', borderRadius: 10, padding: 3 },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  segmentBtnOn: { backgroundColor: '#FFF' },
  segmentText: { fontSize: 13, fontWeight: '600', color: '#8A8780' },
  segmentTextOn: { color: '#111' },
  hint: { fontSize: 12, color: '#A8A59E', marginTop: 10, lineHeight: 18 },
  rangeBtn: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#EEECE6',
  },
  rangeBtnOn: { backgroundColor: '#111' },
  rangeBtnText: { fontSize: 13, fontWeight: '600', color: '#8A8780' },
  rangeBtnTextOn: { color: '#FFF' },
  genre: { marginBottom: 26 },
  genreHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  genreTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 1, color: '#8A8780', textTransform: 'uppercase' },
  genreCount: { fontSize: 12, color: '#A8A59E' },
});
