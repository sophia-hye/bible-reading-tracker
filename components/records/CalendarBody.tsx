import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getDriver } from '../../lib/db/database';
import { bookName, useLocale, useT } from '../../lib/i18n';
import { todayISO } from '../../lib/today';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { useReadingStore } from '../../lib/store/readingStore';
import { BIBLE_BOOKS, getBook } from '../../src/data/bibleData';
import { getMonthReadEvents } from '../../src/db/readingRepo';
import { chapterRanges, verseRanges } from '../../src/domain/dayLog';
import { monthGrid, monthOf, shiftMonth } from '../../src/domain/monthGrid';
import { rangeLabel } from '../../src/domain/readingLabel';
import { useStyles, useColors, type Colors } from '../../lib/theme';

/** 그 장의 마지막 절 번호 — 장을 넘겨 잇는 판정에 쓴다 */
const LAST_VERSE = new Map<number, readonly number[]>(BIBLE_BOOKS.map((b) => [b.order, b.verses]));
function lastVerseOf(bookOrder: number, chapter: number): number {
  return LAST_VERSE.get(bookOrder)?.[chapter - 1] ?? 0;
}

/**
 * 날짜로 돌아보기 — '기록' 탭의 두 보기 가운데 하나 (app/(tabs)/records.tsx).
 *
 * 제목과 보기 전환은 탭이 들고 있다. 여기서는 달력만 그린다.
 */
export function CalendarBody() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const userId = useReadingStore((s) => s.userId);
  const settings = useReadingStore((s) => s.settings);
  // 기록이 바뀌면 달력도 다시 센다 — 오늘 체크한 것이 바로 점으로 보여야 한다
  const readKeys = useReadingStore((s) => s.readKeys);
  const canVerseUnit = usePremiumStore((s) => s.can('verseUnit'));
  // 트래커와 같은 규칙: 절 단위는 프리미엄이다(FR-42·49)
  const byChapter = settings.checkUnit === 'chapter' || !canVerseUnit;

  const today = todayISO();
  const [month, setMonth] = useState(() => monthOf(today));
  const [picked, setPicked] = useState<string | null>(today);

  const events = useMemo(
    () => getMonthReadEvents(getDriver(), userId, month),
    // readKeys는 체크할 때마다 새 Set이 된다 — 그때 다시 읽는다
    [userId, month, readKeys],
  );

  /** 점을 찍을 날 — 장이든 절이든 그날 읽었으면 찍는다 */
  const readDays = useMemo(() => {
    const days = new Set<string>();
    for (const e of events.chapters) days.add(e.date);
    for (const e of events.verses) days.add(e.date);
    return days;
  }, [events]);

  /** 고른 날에 읽은 곳 — 체크 단위에 따라 장으로도, 절로도 말한다 */
  const lines = useMemo(() => {
    if (picked === null) return [];
    const ranges = byChapter
      ? chapterRanges(events.chapters.filter((e) => e.date === picked))
      : verseRanges(
          events.verses.filter((e) => e.date === picked),
          lastVerseOf,
        );
    return ranges.map((r) => rangeLabel(r, bookName(getBook(r.bookOrder), locale), locale));
  }, [picked, byChapter, events, locale]);

  const weeks = useMemo(() => monthGrid(month), [month]);
  const [year, monthNo] = [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
  const weekdays = t('calendar.weekdays').split(',');

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.sub}>{t(byChapter ? 'calendar.subChapter' : 'calendar.subVerse')}</Text>

      <View style={styles.monthRow}>
        <Pressable
          onPress={() => setMonth((m) => shiftMonth(m, -1))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.prevMonth')}
        >
          <Ionicons name="chevron-back" size={22} color={c.textBody} />
        </Pressable>
        <Text style={styles.monthTitle}>{t('calendar.monthTitle', { y: year, m: monthNo })}</Text>
        <Pressable
          onPress={() => setMonth((m) => shiftMonth(m, 1))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.nextMonth')}
        >
          <Ionicons name="chevron-forward" size={22} color={c.textBody} />
        </Pressable>
      </View>

      <View style={styles.weekdayRow}>
        {weekdays.map((w, i) => (
          <Text key={w + String(i)} style={[styles.weekday, i === 0 && styles.sunday]}>
            {w}
          </Text>
        ))}
      </View>

      {weeks.map((week, wi) => (
        <View key={String(wi)} style={styles.week}>
          {week.map((date, di) => {
            if (date === null) return <View key={`b${String(di)}`} style={styles.cell} />;
            const day = Number(date.slice(8, 10));
            const read = readDays.has(date);
            const isPicked = date === picked;
            return (
              <Pressable
                key={date}
                style={styles.cell}
                onPress={() => setPicked(date)}
                accessibilityRole="button"
                accessibilityState={{ selected: isPicked }}
                accessibilityLabel={`${String(day)} ${read ? t('calendar.readDay') : t('calendar.none')}`}
              >
                <View
                  style={[
                    styles.dayBox,
                    isPicked && styles.dayBoxOn,
                    date === today && styles.dayToday,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      di === 0 && styles.sunday,
                      isPicked && styles.dayTextOn,
                    ]}
                  >
                    {day}
                  </Text>
                </View>
                {/* 읽은 날에만 점. 안 읽은 날은 비워 둔다 — 빈 자리가 더 정직하다 */}
                <View style={[styles.dot, read && styles.dotOn]} />
              </Pressable>
            );
          })}
        </View>
      ))}

      {picked !== null && (
        <View style={styles.detail}>
          <Text style={styles.detailTitle}>
            {t('calendar.dayTitle', {
              m: Number(picked.slice(5, 7)),
              d: Number(picked.slice(8, 10)),
            })}
          </Text>
          {lines.length === 0 ? (
            <Text style={styles.detailEmpty}>{t('calendar.none')}</Text>
          ) : (
            lines.map((line) => (
              <Text key={line} style={styles.detailLine}>
                {line}
              </Text>
            ))
          )}
          {byChapter && canVerseUnit === false && lines.length > 0 && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/premium',
                  params: { reason: 'verseUnit' },
                })
              }
              accessibilityRole="button"
            >
              <Text style={styles.detailMore}>{t('calendar.verseHint')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    // 위 여백은 8 - 기록 탭 머리와 칩 줄 사이와 같은 값이다. 좌우 20을 그대로
    // 쓰려고 padding 하나로 두었더니 칩 줄 아래만 20이 되어 혼자 넓었다
    // (이 본문은 app/(tabs)/records.tsx에서만 쓴다).
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
    sub: { fontSize: 13, color: c.muted },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 16,
      marginBottom: 10,
    },
    monthTitle: { fontSize: 17, fontWeight: '700', color: c.text },
    weekdayRow: { flexDirection: 'row', marginBottom: 4 },
    weekday: { flex: 1, textAlign: 'center', fontSize: 12, color: c.muted },
    sunday: { color: c.accent },
    week: { flexDirection: 'row' },
    cell: { flex: 1, alignItems: 'center', paddingVertical: 5 },
    dayBox: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayBoxOn: { backgroundColor: c.text },
    dayToday: { borderWidth: 1, borderColor: c.dim },
    dayText: { fontSize: 15, color: c.textBody },
    dayTextOn: { color: c.onAccent, fontWeight: '700' },
    dot: {
      width: 5,
      height: 5,
      borderRadius: 3,
      marginTop: 3,
      backgroundColor: 'transparent',
    },
    dotOn: { backgroundColor: c.text },
    detail: {
      marginTop: 18,
      backgroundColor: c.surface,
      borderRadius: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: c.border,
      gap: 6,
    },
    detailTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: c.text,
      marginBottom: 2,
    },
    detailLine: { fontSize: 15, color: c.textBody, lineHeight: 22 },
    detailEmpty: { fontSize: 14, color: c.muted },
    detailMore: {
      fontSize: 13,
      color: c.accent,
      textDecorationLine: 'underline',
      marginTop: 6,
    },
  });
