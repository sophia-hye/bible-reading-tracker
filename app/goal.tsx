import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReadingOrderPicker } from '../components/ReadingOrderPicker';
import { bookName, useLocale, useT } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/bibleText';
import { goalFromSettings, type Locale } from '../lib/settings';
import { usePremiumStore } from '../lib/store/premiumStore';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import {
  GOAL_PRESETS,
  goalBooks,
  goalChapterTotal,
  goalDeadline,
  goalProgress,
  type GoalScopeKind,
  type ReadingGoal,
} from '../src/domain/goal';
import type { ReadingOrder } from '../src/domain/readingOrder';
import { LAST_OT_ORDER, TOTAL_BOOKS } from '../src/types/bible';
import { todayISO } from '../lib/today';
import { useStyles, useColors, type Colors } from '../lib/theme';

const DAY_CHOICES = [30, 60, 90, 180, 365];

function formatDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return '-';
  // 로컬 시각으로 만든다 — ISO 문자열을 그대로 Date에 넣으면 UTC로 읽혀 날짜가 하루 밀릴 수 있다
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'ko-KR', {
    month: 'long',
    day: 'numeric',
  });
}

function chaptersOf(orders: readonly number[]): number {
  return orders.reduce(
    (sum, order) => sum + (BIBLE_BOOKS.find((b) => b.order === order)?.chapterCount ?? 0),
    0,
  );
}

export default function GoalScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const canCustomGoal = usePremiumStore((s) => s.can('customGoal'));
  const locale = useLocale();
  const { settings, setGoal, isRead } = useReadingStore();
  const saved = goalFromSettings(settings);

  const [kind, setKind] = useState<GoalScopeKind>(saved.kind);
  const [preset, setPreset] = useState<string | null>(
    saved.kind === 'preset' ? saved.preset : null,
  );
  const [books, setBooks] = useState<number[]>([...saved.books]);
  const [days, setDays] = useState(saved.days);
  const [order, setOrder] = useState<ReadingOrder>(settings.order);
  const [customOrder, setCustomOrder] = useState<number[]>([...settings.customOrder]);
  const [translation, setTranslation] = useState(settings.translation);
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

  // 사용자 지정 편집 대상은 "고른 범위"다 — 범위를 바꾸면 목록도 함께 따라온다
  const scopeBooks = useMemo(
    // 고른 권이 0권이면 goalBooks가 전체 66권으로 되돌린다. 아직 고르지 않은 상태에서
    // 66권을 배열하게 하지 않으려고, 그때는 빈 목록을 넘긴다.
    () => (kind === 'books' && books.length === 0 ? [] : goalBooks(draft, BIBLE_BOOKS)),
    // 기간만 바뀌어도 다시 세지 않는다 — 범위를 정하는 값만 본다
    [kind, preset, books], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const total = goalChapterTotal(draft, BIBLE_BOOKS);
  const progress = goalProgress(draft, BIBLE_BOOKS, isRead, todayISO());
  const perDay = Math.ceil(total / Math.max(1, days));
  const emptyBooks = kind === 'books' && books.length === 0;

  const toggleBook = (order: number) => {
    setBooks((prev) =>
      prev.includes(order)
        ? prev.filter((o) => o !== order)
        : [...prev, order].sort((a, b) => a - b),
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
      saved.books.every((bookOrder, i) => bookOrder === draft.books[i]);
    // 맞춤 계획은 프리미엄이다 — 기간만 바꿔 다시 저장하는 길로 'books'가 유지되지 않게
    // 저장 시점에도 막는다(FR-24·49)
    if (draft.kind === 'books' && !canCustomGoal) {
      router.push({ pathname: '/premium', params: { reason: 'customGoal' } });
      return;
    }
    try {
      // 목표와 순서를 한 번에 — 절반만 저장된 채 "저장 실패"를 알리는 일이 없도록.
      // 순서만 바꾼 경우는 unchanged가 참이라 시작일이 그대로 유지된다(기한이 밀리지 않는다).
      await setGoal(
        {
          ...draft,
          startedOn: unchanged && saved.startedOn ? saved.startedOn : todayISO(),
        },
        { order, customOrder, translation },
      );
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
          <Ionicons name="close" size={26} color={c.textSoft} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('goal.title')}</Text>
        <Text style={styles.sub}>{t('goal.sub')}</Text>

        {/*
          역본이 범위보다 앞에 선다. "무엇을 몇 장" 이전에 "어느 성경"이 정해져야 하고,
          회독 기록이 역본마다 따로 쌓이므로 목표를 세우는 자리에서 함께 보여야 한다.
          여기 없던 동안 역본을 바꾸는 길은 온보딩과 본문 화면 상단 토글뿐이었다.
        */}
        <Text style={styles.kicker}>{t('goal.version')}</Text>
        {TRANSLATIONS.map((item) => {
          const on = translation === item.id;
          return (
            <Pressable
              key={item.id}
              style={[styles.row, on && styles.rowOn]}
              onPress={() => setTranslation(item.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <View style={styles.rowText}>
                {/*
                  개역한글만 이름을 옮긴다 — 영어로 보는 사람에게 '개역한글'은 읽히지 않는다.
                  앞으로 번들 역본이 늘면 그 역본의 label과 출처 표기로 떨어진다(이름을 박아 두면
                  새 역본이 WEB 이름을 달고 뜬다). 온보딩과 같은 문구를 쓴다.
                */}
                <Text style={styles.rowTitle}>{item.id === 'KRV' ? t('onb.krv') : item.label}</Text>
                <Text style={styles.rowSub}>
                  {item.id === 'KRV'
                    ? t('onb.krvMeta')
                    : item.id === 'WEB'
                      ? t('onb.webMeta')
                      : item.attribution}
                </Text>
              </View>
              {on && <Ionicons name="checkmark-circle" size={22} color={c.accent} />}
            </Pressable>
          );
        })}
        {translation !== settings.translation ? (
          <Text style={styles.note}>{t('goal.versionNote')}</Text>
        ) : null}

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
          {kind === 'whole' && <Ionicons name="checkmark-circle" size={22} color={c.accent} />}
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
                  {t('goal.presetName', {
                    name: locale === 'en' ? item.nameEn : item.nameKo,
                  })}
                </Text>
                <Text style={styles.rowSub}>
                  {t('goal.scopeMeta', {
                    books: item.orders.length,
                    chapters: chaptersOf(item.orders),
                  })}
                </Text>
              </View>
              {on && <Ionicons name="checkmark-circle" size={22} color={c.accent} />}
            </Pressable>
          );
        })}

        <Pressable
          style={[styles.row, kind === 'books' && styles.rowOn]}
          onPress={() => {
            // 책을 직접 고르는 맞춤 계획은 프리미엄이다(FR-24·49).
            // 성경 완독과 추천 계획(preset)은 그대로 무료다.
            if (!canCustomGoal) {
              router.push({
                pathname: '/premium',
                params: { reason: 'customGoal' },
              });
              return;
            }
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
          {!canCustomGoal && <Ionicons name="lock-closed-outline" size={18} color={c.accent} />}
          {canCustomGoal && kind === 'books' && (
            <Ionicons name="checkmark-circle" size={22} color={c.accent} />
          )}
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
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {t('goal.days', { n: choice })}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.kicker}>{t('goal.order')}</Text>
        <ReadingOrderPicker
          value={order}
          onChange={setOrder}
          scopeBooks={scopeBooks}
          customOrder={customOrder}
          onCustomOrderChange={setCustomOrder}
          locale={locale}
        />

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
            <Text style={styles.sumValue}>
              {formatDate(goalDeadline(draft, todayISO()), locale)}
            </Text>
          </View>
          {progress.readChapters > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>{t('goal.alreadyRead')}</Text>
              <Text style={styles.sumValue}>
                {t('goal.readMeta', {
                  n: progress.readChapters,
                  pct: Math.round(progress.percent * 100),
                })}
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
              <Ionicons name="chevron-back" size={24} color={c.textSoft} />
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
            <Pressable
              style={styles.shortcut}
              onPress={() => selectRange(LAST_OT_ORDER + 1, TOTAL_BOOKS)}
            >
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
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={21}
                    color={on ? c.accent : c.dim}
                  />
                  <Text style={styles.bookName}>{bookName(book, locale)}</Text>
                  <Text style={styles.bookMeta}>
                    {t('goal.chapters', { n: book.chapterCount })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            style={styles.primary}
            onPress={() => setPicking(false)}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>
              {books.length > 0 ? t('goal.pickDone', { n: books.length }) : t('goal.pickClose')}
            </Text>
          </Pressable>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: { paddingHorizontal: 16, paddingTop: 4 },
    content: { padding: 24, paddingTop: 8, paddingBottom: 24 },
    title: { fontSize: 28, fontWeight: '700', color: c.text },
    sub: { fontSize: 14, color: c.muted, marginTop: 6, marginBottom: 22 },
    kicker: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
      marginTop: 18,
      marginBottom: 10,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: c.border,
      padding: 16,
      marginBottom: 10,
    },
    rowOn: { borderColor: c.text },
    rowText: { flex: 1 },
    rowTitle: { fontSize: 16, fontWeight: '600', color: c.text },
    rowSub: { fontSize: 13, color: c.muted, marginTop: 2 },
    note: {
      fontSize: 13,
      lineHeight: 19,
      color: c.muted,
      marginTop: -2,
      marginBottom: 4,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    chipOn: { borderColor: c.text, backgroundColor: c.text },
    chipText: { fontSize: 14, fontWeight: '600', color: c.textBody },
    chipTextOn: { color: c.onAccent },
    warn: { marginTop: 14, fontSize: 13, color: c.accent, lineHeight: 19 },
    summary: {
      marginTop: 24,
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 18,
      gap: 12,
    },
    sumRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
    },
    sumLabel: { fontSize: 14, color: c.muted },
    sumValue: { fontSize: 15, fontWeight: '700', color: c.text },
    primary: {
      backgroundColor: c.text,
      marginHorizontal: 24,
      marginBottom: 12,
      borderRadius: 28,
      paddingVertical: 16,
      alignItems: 'center',
    },
    primaryText: { color: c.onAccent, fontSize: 16, fontWeight: '700' },
    pickHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    pickTitle: { fontSize: 17, fontWeight: '700', color: c.text },
    pickList: { paddingBottom: 24 },
    clear: { fontSize: 14, color: c.accent, fontWeight: '600' },
    shortcuts: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    shortcut: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    shortcutText: { fontSize: 13, fontWeight: '600', color: c.textBody },
    bookRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.bg,
    },
    bookName: { flex: 1, fontSize: 16, color: c.textSoft },
    bookMeta: { fontSize: 13, color: c.faint },
  });
