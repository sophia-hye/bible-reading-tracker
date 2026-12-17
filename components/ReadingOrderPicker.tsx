import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../lib/i18n';
import type { Locale } from '../lib/settings';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import {
  moveBookOrderToFront,
  orderBooks,
  readingSequence,
  READING_ORDERS,
  swapBookOrders,
  type ReadingOrder,
} from '../src/domain/readingOrder';
import type { BibleBook } from '../src/types/bible';
import { BookOrderList } from './BookOrderList';
import { useStyles, type Colors } from '../lib/theme';

/** 순서 하나당 이름과 설명 — 목표 화면과 온보딩이 같은 문구를 쓰도록 한곳에 둔다 */
const LABELS: Record<ReadingOrder, { label: string; desc: string }> = {
  canonical: { label: 'goal.orderCanonical', desc: 'goal.orderCanonicalDesc' },
  'nt-first': { label: 'goal.orderNtFirst', desc: 'goal.orderNtFirstDesc' },
  genre: { label: 'goal.orderGenre', desc: 'goal.orderGenreDesc' },
  custom: { label: 'goal.orderCustom', desc: 'goal.orderCustomDesc' },
};

interface Props {
  value: ReadingOrder;
  onChange: (order: ReadingOrder) => void;
  /** 목표가 고른 범위 — 사용자 지정은 이 안에서만 차례를 바꾼다 */
  scopeBooks: readonly BibleBook[];
  /** 지금까지 짠 차례 (범위 밖 권까지 담을 수 있다) */
  customOrder: readonly number[];
  onCustomOrderChange: (orders: number[]) => void;
  locale: Locale;
}

/**
 * 통독 순서 선택 (FR-04a). 고른 순서대로 홈의 "오늘 읽을 분량"이 다음 장을 찾는다.
 * 고른 범위를 바꾸지 않고 지나는 차례만 바꾸므로, 목표 분량·기한은 그대로다.
 */
export function ReadingOrderPicker({
  value,
  onChange,
  scopeBooks,
  customOrder,
  onCustomOrderChange,
  locale,
}: Props) {
  const styles = useStyles(makeStyles);
  const t = useT();

  // 홈의 추천과 같은 함수로 세운다 — 보이는 차례와 실제 읽는 차례가 어긋나지 않게
  const arranged = useMemo(
    () =>
      value === 'custom' ? readingSequence(BIBLE_BOOKS, scopeBooks, 'custom', customOrder) : [],
    [value, scopeBooks, customOrder],
  );

  /**
   * 차례는 늘 66권 전체로 저장한다. 범위를 좁힌 채 한 권만 옮겨도, 예전에 짜 둔
   * 범위 밖 권의 자리가 사라지지 않게 하기 위해서다.
   */
  const fullOrder = () => orderBooks(BIBLE_BOOKS, 'custom', customOrder).map((book) => book.order);

  const move = (index: number, delta: number) => {
    const moved = arranged[index]?.order;
    const neighbour = arranged[index + delta]?.order;
    if (moved === undefined || neighbour === undefined) return;
    onCustomOrderChange(swapBookOrders(fullOrder(), moved, neighbour));
  };

  const moveToTop = (index: number) => {
    const moved = arranged[index]?.order;
    if (moved === undefined || index === 0) return;
    onCustomOrderChange(moveBookOrderToFront(fullOrder(), moved));
  };

  return (
    <View>
      <View style={styles.chips}>
        {READING_ORDERS.map((order) => {
          const on = value === order;
          return (
            <Pressable
              key={order}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => onChange(order)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {t(LABELS[order].label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.desc}>{t(LABELS[value].desc)}</Text>

      {/* 범위가 아직 비어 있으면(직접 고르기 0권) 목록을 펼치지 않는다 —
          goalBooks가 전체 66권으로 되돌리므로, 고르지도 않은 권을 배열하게 된다 */}
      {value === 'custom' && arranged.length > 0 ? (
        <>
          {customOrder.length === 0 ? (
            <Text style={styles.hint}>{t('goal.orderCustomEmpty')}</Text>
          ) : null}
          <BookOrderList books={arranged} onMove={move} onMoveToTop={moveToTop} locale={locale} />
          <Pressable
            onPress={() => onCustomOrderChange([])}
            style={styles.reset}
            hitSlop={6}
            accessibilityRole="button"
          >
            <Text style={styles.resetText}>{t('goal.orderReset')}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    // 네 개가 한 줄에 들어가면 글자가 잘린다 — 2x2로 접는다
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexGrow: 1,
      flexBasis: '45%',
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
    },
    chipOn: { backgroundColor: c.text },
    chipText: { fontSize: 13, fontWeight: '600', color: c.muted },
    chipTextOn: { color: c.onAccent },
    desc: { fontSize: 13, color: c.muted, marginTop: 10, lineHeight: 19 },
    hint: { fontSize: 12, color: c.faint, marginTop: 8 },
    reset: { alignSelf: 'flex-start', paddingVertical: 10 },
    resetText: {
      fontSize: 13,
      color: c.muted,
      textDecorationLine: 'underline',
    },
  });
