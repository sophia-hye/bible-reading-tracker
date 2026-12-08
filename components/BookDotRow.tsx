import { useRouter } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bookName } from '../lib/i18n';
import type { Locale } from '../lib/settings';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import { chapterSizeStep, computeChapterSizeThresholds } from '../src/domain/dotSize';
import type { BibleBook } from '../src/types/bible';
import { ChapterDot, DotMatrix, useDotGridWidth } from './DotMatrix';

const THRESHOLDS = computeChapterSizeThresholds(BIBLE_BOOKS);

/** 범위 선택으로 잡아 둔 시작 점 — 트래커 전체에서 하나만 있다 */
export interface RangeStart {
  book: number;
  position: number;
}

interface Props {
  book: BibleBook;
  /** 이 책의 장별 읽음 여부('1'/'0'). 이 문자열이 그대로면 다시 그리지 않는다 */
  readMask: string;
  byChapter: boolean;
  /** 범위 선택 모드 — 시작 장을 누르고 끝 장을 누르면 사이가 한 번에 적용된다 */
  rangeMode: boolean;
  /** 이 책에 잡아 둔 시작 장(1-based). 다른 책에 잡혀 있으면 null */
  pending: number | null;
  /** 시작 점을 옮긴다 — 트래커가 한 곳만 쥐도록 setState를 그대로 받는다 */
  setRange: (start: RangeStart | null) => void;
  locale: Locale;
}

/**
 * 트래커의 책 한 줄. 66권 1,189개 점이 한 화면에 있어, 장 하나를 체크할 때마다 전부
 * 다시 그리면 드래그가 끊긴다. 그래서 props를 문자열·불리언으로만 받아 memo로 감싸고,
 * 상태가 바뀐 책만 다시 그린다.
 */
export const BookDotRow = React.memo(function BookDotRow({
  book,
  readMask,
  byChapter,
  rangeMode,
  pending,
  setRange,
  locale,
}: Props) {
  const router = useRouter();
  // 책 이름과 점의 왼쪽 선을 맞춘다 — 격자는 제스처 띠를 피해 가운데로 놓인다
  const gridWidth = useDotGridWidth();
  const setChapterUnit = useReadingStore((s) => s.setChapterUnit);
  const flushChapterWrites = useReadingStore((s) => s.flushChapterWrites);

  const dots = useMemo<ChapterDot[]>(
    () =>
      book.verses.map((verseCount, i) => ({
        chapter: i + 1,
        sizeStep: chapterSizeStep(verseCount, THRESHOLDS),
        fill: readMask[i] === '1' ? '#111111' : null,
      })),
    [book, readMask],
  );

  const firstUnread = useMemo(() => {
    const index = readMask.indexOf('0');
    return index === -1 ? 1 : index + 1;
  }, [readMask]);

  const openBook = useCallback(() => {
    router.push(`/book/${book.order}/${firstUnread}`);
  }, [router, book.order, firstUnread]);

  const onToggle = useCallback(
    (chapter: number) => {
      // 절 단위에서는 점을 눌러 절 그리드로 들어가고, 장 단위에서는 그 자리에서 체크한다
      if (byChapter) setChapterUnit(book.order, chapter, readMask[chapter - 1] !== '1');
      else router.push(`/book/${book.order}/${chapter}`);
    },
    [byChapter, book.order, readMask, router, setChapterUnit],
  );

  const onPendingChange = useCallback(
    (position: number | null) => {
      setRange(position === null ? null : { book: book.order, position });
    },
    [setRange, book.order],
  );

  const onSet = useCallback(
    (chapter: number, read: boolean) => {
      // 드래그 중 — 쓰기와 점 채움만. 집계·동기화는 onSetEnd에서 한 번에
      setChapterUnit(book.order, chapter, read, true);
    },
    [book.order, setChapterUnit],
  );

  return (
    <View style={[styles.book, { width: gridWidth }]}>
      <Pressable onPress={openBook} hitSlop={6} accessibilityRole="button">
        <Text style={styles.bookName}>{bookName(book, locale)} ›</Text>
      </Pressable>
      <DotMatrix
        dots={dots}
        onToggle={onToggle}
        onSet={byChapter ? onSet : undefined}
        onSetEnd={byChapter ? flushChapterWrites : undefined}
        rangeMode={byChapter && rangeMode}
        pending={pending}
        onPendingChange={onPendingChange}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  book: { marginTop: 12, alignSelf: 'center' },
  bookName: { fontSize: 15, fontWeight: '600', color: '#222', marginBottom: 2 },
});
