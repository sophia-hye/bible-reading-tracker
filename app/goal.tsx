import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { bookName, useLocale, useT } from '../lib/i18n';
import { goalFromSettings, type Locale } from '../lib/settings';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import {
  GOAL_PRESETS,
  goalChapterTotal,
  goalDeadline,
  goalProgress,
  type GoalScopeKind,
  type ReadingGoal,
} from '../src/domain/goal';
import { LAST_OT_ORDER, TOTAL_BOOKS } from '../src/types/bible';

const DAY_CHOICES = [30, 60, 90, 180, 365];

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return '-';
  // 로컬 시각으로 만든다 — ISO 문자열을 그대로 Date에 넣으면 UTC로 읽혀 날짜가 하루 밀릴 수 있다
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'ko-KR', { month: 'long', day: 'numeric' });
}

function chaptersOf(orders: readonly number[]): number {
  return orders.reduce((sum, order) => sum + (BIBLE_BOOKS.find((b) => b.order === order)?.chapterCount ?? 0), 0);
}

export default function GoalScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { settings, setGoal, isRead } = useReadingStore();
  const saved = goalFromSettings(settings);

  const [kind, setKind] = useState<GoalScopeKind>(saved.kind);
  const [preset, setPreset] = useState<string | null>(saved.kind === 'preset' ? saved.preset : null);
  const [books, setBooks] = useState<number[]>([...saved.books]);
  const [days, setDays] = useState(saved.days);
  const [picking, setPicking] = useState(false);

  // 저장값은 고른 범위만 담는다 — 완독 목표에 쓰이지 않는 프리셋·책 목록이 남지 않게
  const draft: ReadingGoal = useMemo(
    () => ({
      kind,
      preset: kind === 'preset' ? preset : null,
      books: kind === 'books' ? books : [],
      days,
      startedOn: saved.startedOn || todayISO(),
    }),
    [kind, preset, books, days, saved.startedOn],
  );

  const total = goalChapterTotal(draft, BIBLE_BOOKS);
  const progress = goalProgress(draft, BIBLE_BOOKS, isRead, todayISO());
  const perDay = Math.ceil(total / Math.max(1, days));
  const emptyBooks = kind === 'books' && books.length === 0;

  const toggleBook = (order: number) => {
    setBooks((prev) =>
      prev.includes(order) ? prev.filter((o) => o !== order) : [...prev, order].sort((a, b) => a - b),
    );
  };

  const selectRange = (from: number, to: number) => {
    setBooks(Array.from({ length: to - from + 1 }, (_v, i) => from + i));
  };

  const save = async () => {
    // 범위나 기간이 바뀌면 그날부터 다시 센다. 그대로면 시작일을 지킨다.
    const unchanged =
      saved.kind === draft.kind &&
      saved.preset === draft.preset &&
      saved.days === draft.days &&
      saved.books.length === draft.books.length &&
      saved.books.every((order, i) => order === draft.books[i]);
    try {
      await setGoal({ ...draft, startedOn: unchanged && saved.startedOn ? saved.startedOn : todayISO() });
      router.back();
    } catch {
      // 조용히 삼키면 저장된 줄 알게 된다 — 화면을 닫지 않고 이유를 알린다
      Alert.alert(t('goal.saveFailed'));
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="close" size={26} color="#222" />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('goal.title')}</Text>
        <Text style={styles.sub}>{t('goal.sub')}</Text>

        <Text style={styles.kicker}>{t('goal.scope')}</Text>

        <Pressable
          style={[styles.row, kind === 'whole' && styles.rowOn]}
          onPress={() => setKind('whole')}
          accessibilityRole="radio"
          accessibilityState={{ checked: kind === 'whole' }}
        >
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t('goal.whole')}</Text>
            <Text style={styles.rowSub}>{t('goal.wholeMeta')}</Text>
          </View>
          {kind === 'whole' && <Ionicons name="checkmark-circle" size={22} color="#B91C1C" />}
        </Pressable>

        {GOAL_PRESETS.map((item) => {
          const on = kind === 'preset' && preset === item.id;
          return (
            <Pressable
              key={item.id}
              style={[styles.row, on && styles.rowOn]}
              onPress={() => {
                setKind('preset');
                setPreset(item.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>
                  {t('goal.presetName', { name: locale === 'en' ? item.nameEn : item.nameKo })}
                </Text>
                <Text style={styles.rowSub}>
                  {t('goal.scopeMeta', { books: item.orders.length, chapters: chaptersOf(item.orders) })}
                </Text>
              </View>
              {on && <Ionicons name="checkmark-circle" size={22} color="#B91C1C" />}
            </Pressable>
          );
        })}

        <Pressable
          style={[styles.row, kind === 'books' && styles.rowOn]}
          onPress={() => {
            setKind('books');
            setPicking(true);
          }}
          accessibilityRole="radio"
          accessibilityState={{ checked: kind === 'books' }}
        >
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t('goal.pick')}</Text>
            <Text style={styles.rowSub}>
              {books.length > 0 ? t('goal.pickCount', { n: books.length }) : t('goal.pickEmpty')}
            </Text>
          </View>
          {kind === 'books' && <Ionicons name="checkmark-circle" size={22} color="#B91C1C" />}
        </Pressable>

        <Text style={styles.kicker}>{t('goal.period')}</Text>
        <View style={styles.chips}>
          {DAY_CHOICES.map((choice) => {
            const on = days === choice;
            return (
              <Pressable
                key={choice}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => setDays(choice)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{t('goal.days', { n: choice })}</Text>
              </Pressable>
            );
          })}
        </View>

        {emptyBooks ? <Text style={styles.warn}>{t('goal.emptyWarn')}</Text> : null}

        <View style={styles.summary}>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>{t('goal.total')}</Text>
            <Text style={styles.sumValue}>{t('goal.chapters', { n: total })}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>{t('goal.perDay')}</Text>
            <Text style={styles.sumValue}>{t('goal.perDayValue', { n: perDay })}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>{t('goal.deadline')}</Text>
            <Text style={styles.sumValue}>{formatDate(goalDeadline(draft, todayISO()), locale)}</Text>
          </View>
          {progress.readChapters > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('goal.alreadyRead')}</Text>
              <Text style={styles.sumValue}>
                {t('goal.readMeta', { n: progress.readChapters, pct: Math.round(progress.percent * 100) })}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <Pressable style={styles.primary} onPress={save} accessibilityRole="button">
        <Text style={styles.primaryText}>{t('goal.start')}</Text>
      </Pressable>

      {/* 권 선택은 모달로 — 안드로이드 백 버튼이 목표 화면 전체가 아니라 이 목록만 닫는다 */}
      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.pickHead}>
            <Pressable onPress={() => setPicking(false)} hitSlop={10} accessibilityRole="button">
              <Ionicons name="chevron-back" size={24} color="#222" />
            </Pressable>
            <Text style={styles.pickTitle}>{t('goal.pickTitle', { n: books.length })}</Text>
            <Pressable onPress={() => setBooks([])} hitSlop={10} accessibilityRole="button">
              <Text style={styles.clear}>{t('goal.clear')}</Text>
            </Pressable>
          </View>
          <View style={styles.shortcuts}>
            <Pressable style={styles.shortcut} onPress={() => selectRange(1, LAST_OT_ORDER)}>
              <Text style={styles.shortcutText}>{t('goal.otAll')}</Text>
            </Pressable>
            <Pressable style={styles.shortcut} onPress={() => selectRange(LAST_OT_ORDER + 1, TOTAL_BOOKS)}>
              <Text style={styles.shortcutText}>{t('goal.ntAll')}</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.pickList}>
            {BIBLE_BOOKS.map((book) => {
              const on = books.includes(book.order);
              return (
                <Pressable
                  key={book.order}
                  style={styles.bookRow}
                  onPress={() => toggleBook(book.order)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                >
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={21} color={on ? '#B91C1C' : '#C4C0B8'} />
                  <Text style={styles.bookName}>{bookName(book, locale)}</Text>
                  <Text style={styles.bookMeta}>{t('goal.chapters', { n: book.chapterCount })}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable style={styles.primary} onPress={() => setPicking(false)} accessibilityRole="button">
            <Text style={styles.primaryText}>
              {books.length > 0 ? t('goal.pickDone', { n: books.length }) : t('goal.pickClose')}
            </Text>
          </Pressable>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { paddingHorizontal: 16, paddingTop: 4 },
  content: { padding: 24, paddingTop: 8, paddingBottom: 24 },
  title: { fontSize: 28, fontWeight: '700', color: '#111' },
  sub: { fontSize: 14, color: '#8A8780', marginTop: 6, marginBottom: 22 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1, color: '#8A8780', textTransform: 'uppercase', marginTop: 18, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 14, borderWidth: 1.5, borderColor: '#EFEDE7', padding: 16, marginBottom: 10 },
  rowOn: { borderColor: '#111' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  rowSub: { fontSize: 13, color: '#8A8780', marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, borderWidth: 1.5, borderColor: '#E5E3DE', backgroundColor: '#FFF' },
  chipOn: { borderColor: '#111', backgroundColor: '#111' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#444' },
  chipTextOn: { color: '#FFF' },
  warn: { marginTop: 14, fontSize: 13, color: '#B91C1C', lineHeight: 19 },
  summary: { marginTop: 24, backgroundColor: '#FFF', borderRadius: 14, borderWidth: 1, borderColor: '#EFEDE7', padding: 18, gap: 12 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sumLabel: { fontSize: 14, color: '#8A8780' },
  sumValue: { fontSize: 15, fontWeight: '700', color: '#111' },
  primary: { backgroundColor: '#111', marginHorizontal: 24, marginBottom: 12, borderRadius: 28, paddingVertical: 16, alignItems: 'center' },
  primaryText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  pickHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#ECEAE4' },
  pickTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  pickList: { paddingBottom: 24 },
  clear: { fontSize: 14, color: '#B91C1C', fontWeight: '600' },
  shortcuts: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  shortcut: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1.5, borderColor: '#E5E3DE', backgroundColor: '#FFF' },
  shortcutText: { fontSize: 13, fontWeight: '600', color: '#444' },
  bookRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F2F0EB' },
  bookName: { flex: 1, fontSize: 16, color: '#222' },
  bookMeta: { fontSize: 13, color: '#A8A59E' },
});
