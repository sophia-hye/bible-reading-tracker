import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bookName, useT } from '../lib/i18n';
import type { Locale } from '../lib/settings';
import type { BibleBook } from '../src/types/bible';
import { useColors, useStyles, type Colors } from '../lib/theme';

interface Props {
  /** 지금 차례대로의 책 목록 */
  books: readonly BibleBook[];
  /** index의 책을 한 칸 위(-1)나 아래(+1)로 */
  onMove: (index: number, delta: number) => void;
  /** index의 책을 맨 앞으로 — 66권에서 한 칸씩 올리는 것은 실용적이지 않다 */
  onMoveToTop: (index: number) => void;
  locale: Locale;
}

interface RowProps {
  book: BibleBook;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  locale: Locale;
  onMove: (index: number, delta: number) => void;
  onMoveToTop: (index: number) => void;
}

/** 한 줄 — 자리가 바뀐 줄만 다시 그리도록 memo로 감싼다(완독 목표면 66줄이다) */
const Row = React.memo(function Row({
  book,
  index,
  isFirst,
  isLast,
  locale,
  onMove,
  onMoveToTop,
}: RowProps) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const name = bookName(book, locale);
  const position = index + 1;
  return (
    <View style={styles.row}>
      <Text style={styles.position}>{position}</Text>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <Pressable
        onPress={() => onMoveToTop(index)}
        disabled={isFirst}
        hitSlop={8}
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel={t('goal.orderMoveTop', { n: position, name })}
        accessibilityState={{ disabled: isFirst }}
      >
        <Ionicons
          name="play-skip-back"
          size={16}
          color={isFirst ? c.borderStrong : c.textBody}
          style={styles.top}
        />
      </Pressable>
      <Pressable
        onPress={() => onMove(index, -1)}
        disabled={isFirst}
        hitSlop={8}
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel={t('goal.orderMoveUp', { n: position, name })}
        accessibilityState={{ disabled: isFirst }}
      >
        <Ionicons name="chevron-up" size={20} color={isFirst ? c.borderStrong : c.textBody} />
      </Pressable>
      <Pressable
        onPress={() => onMove(index, 1)}
        disabled={isLast}
        hitSlop={8}
        style={styles.arrow}
        accessibilityRole="button"
        accessibilityLabel={t('goal.orderMoveDown', { n: position, name })}
        accessibilityState={{ disabled: isLast }}
      >
        <Ionicons name="chevron-down" size={20} color={isLast ? c.borderStrong : c.textBody} />
      </Pressable>
    </View>
  );
});

/**
 * 사용자 지정 순서 편집 (FR-04a). 드래그 대신 위·아래·맨 위 버튼을 쓴다 —
 * 목표 화면이 이미 세로로 스크롤되므로, 드래그를 겹치면 두 제스처가 서로를 빼앗는다.
 */
export function BookOrderList({ books, onMove, onMoveToTop, locale }: Props) {
  const styles = useStyles(makeStyles);
  // 한 번 옮길 때마다 콜백 신원이 바뀌면 memo가 헛돈다 — 최신 콜백은 ref로 읽는다
  const latest = useRef({ onMove, onMoveToTop });
  useEffect(() => {
    latest.current = { onMove, onMoveToTop };
  }, [onMove, onMoveToTop]);

  const handlers = useMemo(
    () => ({
      move: (index: number, delta: number) => latest.current.onMove(index, delta),
      moveToTop: (index: number) => latest.current.onMoveToTop(index),
    }),
    [],
  );

  const last = books.length - 1;
  return (
    <View style={styles.list}>
      {books.map((book, index) => (
        <Row
          key={book.order}
          book={book}
          index={index}
          isFirst={index === 0}
          isLast={index === last}
          locale={locale}
          onMove={handlers.move}
          onMoveToTop={handlers.moveToTop}
        />
      ))}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    list: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      marginTop: 10,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.bg,
    },
    position: { width: 28, fontSize: 12, color: c.faint, fontWeight: '600' },
    name: { flex: 1, fontSize: 15, color: c.textSoft },
    arrow: { paddingHorizontal: 8, paddingVertical: 4 },
    // 아이콘을 세워 '맨 위로'를 가리킨다
    top: { transform: [{ rotate: '90deg' }] },
  });
