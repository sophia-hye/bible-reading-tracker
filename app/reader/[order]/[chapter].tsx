import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChapterNoteSheet } from '../../../components/ChapterNoteSheet';
import { HIGHLIGHT_FILL, HighlightPicker, type VerseRange } from '../../../components/HighlightPicker';
import { attributionFor, loadChapterText, TRANSLATIONS } from '../../../lib/bibleText';
import { getDriver } from '../../../lib/db/database';
import { bookName, useLocale, useT } from '../../../lib/i18n';
import { usePremiumStore } from '../../../lib/store/premiumStore';
import { useReadingStore } from '../../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../../src/data/bibleData';
import {
  getChapterHighlights,
  getChapterNotes,
  setChapterNote,
  setVerseHighlight,
  WHOLE_CHAPTER,
} from '../../../src/db/noteRepo';
import { countVerseReads, getReadVerses, setVerseRead } from '../../../src/db/readingRepo';
import { isChapterComplete } from '../../../src/domain/chapterCompletion';
import { bumpAtEnd, isAtEnd, OVER_SCROLL_IDLE } from '../../../src/domain/overScroll';
import { commonColor, verseAtY, versesBetween, type VerseBand } from '../../../src/domain/verseSelect';
import type { HighlightColor } from '../../../src/domain/note';
import { PAID_VERSIONS } from '../../../src/domain/versionCatalog';
import type { VerseLine } from '../../../src/types/bundledBible';

const FONT_SIZES = [16, 18, 21];

export default function ReaderScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ order: string; chapter: string }>();

  const t = useT();
  const locale = useLocale();
  const ch = (n: number) => (locale === 'en' ? `${n}` : `${n}장`);
  // 역본은 스토어 한 곳에서만 고른다 — 읽음 기록이 역본별이므로 본문과 점이 어긋나면 안 된다
  const { userId, version, cycle, isRead, toggle, setChapterUnit, updateSettings } = useReadingStore();
  const [bookOrder, setBookOrder] = useState(Number(params.order) || 1);
  const [chapter, setChapter] = useState(Number(params.chapter) || 1);
  const [verses, setVerses] = useState<VerseLine[]>([]);
  const [readVerses, setReadVerses] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [fontIdx, setFontIdx] = useState(1);

  // 메모·하이라이트는 프리미엄이다(FR-22·49). 판정이 끝나기 전에는 잠금으로 보내지 않는다.
  const premiumReady = usePremiumStore((s) => s.ready);
  const canNotes = usePremiumStore((s) => s.can('notes'));
  const ownsVersion = usePremiumStore((s) => s.ownsVersion);
  /** 이 장의 메모들. 열쇠는 절 번호, 0은 장 전체 메모 (FR-65) */
  const [notes, setNotes] = useState<Record<number, string>>({});
  /** 메모장을 열어 둔 자리. null이면 닫힘, 0이면 장 전체 메모 */
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [highlights, setHighlights] = useState<Record<number, HighlightColor>>({});
  // 색을 고를 절 범위
  const [coloring, setColoring] = useState<VerseRange | null>(null);
  // 끌어서 고르는 중인 범위 (아직 색을 고르기 전)
  const [selection, setSelection] = useState<VerseRange | null>(null);
  /**
   * 절마다 재어 둔 세로 띠. 글 길이가 제각각이라 계산으로는 알 수 없다.
   * 화면에 그려진 값이므로 state가 아니라 ref다 — 다시 그릴 일이 없다.
   */
  const bands = useRef<Map<number, VerseBand>>(new Map());
  // 길게 눌러 고르기가 시작되었는가. 그 전에는 세로 손짓을 스크롤에 양보한다
  const armed = useRef(false);
  const dragFrom = useRef<number | null>(null);
  const dragCenter = useRef(0);
  /**
   * 고른 범위를 ref로도 들고 있는다. 손을 떼는 순간은 state가 다시 그려지기 전일 수
   * 있어, 그때 읽은 selection이 한 박자 낡은 값일 수 있다.
   */
  const selectionRef = useRef<VerseRange | null>(null);

  // 끝에서 올린 손짓 — 두 번이면 다음 장 (FR-62)
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const overScroll = useRef(OVER_SCROLL_IDLE);
  const [nudge, setNudge] = useState(false);

  // 책/장 선택 모달
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerBook, setPickerBook] = useState<number | null>(null);

  const book = BIBLE_BOOKS.find((b) => b.order === bookOrder);
  const valid = book !== undefined && chapter >= 1 && chapter <= book.chapterCount;

  // 번들 본문이라 네트워크가 없다. 동기로 읽고 실패만 화면에 알린다.
  useEffect(() => {
    if (!valid) return;
    try {
      setVerses(loadChapterText(version, bookOrder, chapter));
      setError(null);
    } catch {
      // 내부 식별자가 섞인 메시지를 그대로 보여주지 않는다
      setVerses([]);
      setError('load');
    }
  }, [valid, version, bookOrder, chapter]);

  useEffect(() => {
    setReadVerses(new Set(getReadVerses(getDriver(), { userId, version, cycle, bookOrder, chapter })));
  }, [userId, version, cycle, bookOrder, chapter]);

  // 본문이 바뀌면 재어 둔 띠는 쓸모없다 — 남겨 두면 엉뚱한 절이 골라진다
  useEffect(() => {
    bands.current = new Map();
    armed.current = false;
    dragFrom.current = null;
    selectionRef.current = null;
    setSelection(null);
  }, [version, bookOrder, chapter]);

  // 장이 바뀌면 센 손짓을 버리고 맨 위에서 다시 읽는다
  useEffect(() => {
    overScroll.current = OVER_SCROLL_IDLE;
    setNudge(false);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [bookOrder, chapter]);

  // 메모·하이라이트는 역본·회차를 가리지 않는다(src/domain/note.ts) — 좌표는 장까지다
  useEffect(() => {
    const ref = { userId, bookOrder, chapter };
    setNotes(getChapterNotes(getDriver(), ref));
    setHighlights(getChapterHighlights(getDriver(), ref));
  }, [userId, bookOrder, chapter]);

  if (!book || !valid) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>{t('reader.notFound')}</Text>
      </SafeAreaView>
    );
  }

  // 장 완독 기준은 번들 역본 중 최소 절 수(verse-counts). 역본에 따라 실제 표시 절 수가 더 많을 수 있다.
  const verseCount = book.verses[chapter - 1]!;
  const shownCount = verses.length > 0 ? verses.length : verseCount;
  const fontSize = FONT_SIZES[fontIdx]!;

  const toggleVerse = (verse: number) => {
    const driver = getDriver();
    const ref = { userId, version, cycle, bookOrder, chapter };
    const willRead = !readVerses.has(verse);
    setVerseRead(driver, { ...ref, verse, read: willRead, now: new Date().toISOString() });
    setReadVerses((prev) => {
      const next = new Set(prev);
      if (willRead) next.add(verse);
      else next.delete(verse);
      return next;
    });
    // 장 읽음 = 절 전부 읽음 (양방향 동기화).
    // 판정은 방금 쓴 DB를 세어 연타로 화면 상태가 밀려도 어긋나지 않게 한다.
    const allRead = isChapterComplete(countVerseReads(driver, ref), verseCount);
    if (allRead !== isRead(bookOrder, chapter)) toggle(bookOrder, chapter);
  };

  /**
   * 이 장을 통째로 읽음/해제한다.
   *
   * 동그라미를 절마다 누르게만 두면 22절짜리 장에 스물두 번이다. 그 중 하나라도 빠지면
   * 장은 끝내 읽음이 되지 않아, 스무 번을 눌러 놓고도 트래커에는 아무것도 올라오지 않는다.
   * 읽는 사람은 "다 읽었다"를 한 번에 말할 수 있어야 한다.
   *
   * 절 행까지 함께 쓰는 경로(setChapterUnit)를 쓴다 - 장만 적어 두면 다음 실행의
   * 정리(reconcileChapters)가 그 체크를 지운다.
   */
  const chapterDone = isRead(bookOrder, chapter);
  const toggleChapterDone = () => {
    const next = !chapterDone;
    setChapterUnit(bookOrder, chapter, next);
    setReadVerses(next ? new Set(Array.from({ length: verseCount }, (_v, i) => i + 1)) : new Set());
  };

  /** verse가 0이면 장 전체 메모, 1 이상이면 그 절의 메모를 연다 */
  const openNote = (verse: number) => {
    if (!premiumReady) return;
    if (!canNotes) {
      router.push({ pathname: '/premium', params: { reason: 'notes' } });
      return;
    }
    setNoteAt(verse);
  };

  const saveNote = (body: string) => {
    if (noteAt === null) return;
    const ref = { userId, bookOrder, chapter };
    setChapterNote(getDriver(), { ...ref, verse: noteAt, body, now: new Date().toISOString() });
    // 저장소가 정규화(공백 정리·길이 자르기)한 결과를 그대로 다시 읽는다 —
    // 화면이 들고 있는 초안과 DB가 어긋나면 다음에 열 때 글이 달라 보인다
    setNotes(getChapterNotes(getDriver(), ref));
    setNoteAt(null);
  };

  /**
   * 길게 눌러 고르기를 시작한다. 손을 떼면 그 절 하나, 그대로 끌면 지나간 절까지다.
   *
   * 여기서 바로 색을 묻지 않는 이유: 길게 누른 손가락이 아직 화면에 있다. 끌 수 있는
   * 여지를 남겨 두어야 "드래그해서 여러 절"이 가능하다.
   */
  const startSelecting = (verse: number) => {
    if (!premiumReady) return;
    if (!canNotes) {
      router.push({ pathname: '/premium', params: { reason: 'notes' } });
      return;
    }
    const band = bands.current.get(verse);
    if (band === undefined) {
      // 띠를 재지 못한 절(아직 그려지지 않음) — 끌기 없이 그 절만 받는다
      setColoring({ from: verse, to: verse });
      return;
    }
    armed.current = true;
    dragFrom.current = verse;
    dragCenter.current = (band.top + band.bottom) / 2;
    selectionRef.current = { from: verse, to: verse };
    setSelection(selectionRef.current);
  };

  /**
   * 길게 누른 뒤 끌지 않고 손을 뗀 경우. 끌었다면 PanResponder가 먼저 가져가
   * 여기까지 오지 않는다.
   */
  const endSelecting = () => {
    if (!armed.current) return;
    armed.current = false;
    const picked = selectionRef.current;
    dragFrom.current = null;
    selectionRef.current = null;
    setSelection(null);
    if (picked !== null) setColoring(picked);
  };

  const selected = useMemo(
    () => (selection === null ? [] : versesBetween(selection.from, selection.to)),
    [selection],
  );

  const coloringVerses = useMemo(
    () => (coloring === null ? [] : versesBetween(coloring.from, coloring.to)),
    [coloring],
  );

  /**
   * 끌어서 고르기. 길게 누른 뒤에만(armed) 손짓을 가져온다 — 그 전에 가져오면
   * 본문을 손가락으로 넘길 수 없다.
   *
   * 세로 위치는 누른 절의 한가운데에서 움직인 만큼으로 센다. 고르는 동안에는 본문이
   * 스크롤되지 않으므로(아래 두 줄) 움직인 거리가 곧 본문 안에서의 거리다.
   */
  const selectResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: () => armed.current,
        onPanResponderMove: (_event, gesture) => {
          const from = dragFrom.current;
          if (from === null) return;
          const verse = verseAtY([...bands.current.values()], dragCenter.current + gesture.dy);
          if (verse === null || selectionRef.current?.to === verse) return;
          selectionRef.current = { from, to: verse };
          setSelection(selectionRef.current);
        },
        onPanResponderRelease: () => {
          armed.current = false;
          dragFrom.current = null;
          const picked = selectionRef.current;
          selectionRef.current = null;
          setSelection(null);
          if (picked !== null) setColoring(picked);
        },
        onPanResponderTerminate: () => {
          armed.current = false;
          dragFrom.current = null;
          selectionRef.current = null;
          setSelection(null);
        },
        // 고르는 중에는 스크롤에 빼앗기지 않는다 — 빼앗기면 범위가 중간에서 끊긴다
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [],
  );

  const pickColor = (color: HighlightColor | null) => {
    const ref = { userId, bookOrder, chapter };
    const now = new Date().toISOString();
    for (const verse of coloringVerses) {
      setVerseHighlight(getDriver(), { ...ref, verse, color, now });
    }
    setHighlights(getChapterHighlights(getDriver(), ref));
    setColoring(null);
  };

  const hasNext = chapter < book.chapterCount;

  // 무엇에 적는 메모인지 제목이 말해 준다 — 장 메모와 절 메모가 같은 창을 쓴다
  const noteTitle =
    noteAt === null || noteAt === WHOLE_CHAPTER
      ? `${bookName(book, locale)} ${ch(chapter)}`
      : `${bookName(book, locale)} ${ch(chapter)} ${locale === 'en' ? `:${noteAt}` : `${noteAt}절`}`;

  const onEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      if (!isAtEnd(contentOffset.y, contentSize.height, layoutMeasurement.height)) {
        // 끝에서 벗어나면 센 것을 버린다 — 위에서 올린 손짓과 섞이면 안 된다
        overScroll.current = OVER_SCROLL_IDLE;
        setNudge(false);
        return;
      }
      if (!hasNext) return;
      const result = bumpAtEnd(overScroll.current, Date.now());
      overScroll.current = result.state;
      setNudge(result.state.count > 0);
      if (result.advance) setChapter((c) => Math.min(book.chapterCount, c + 1));
    },
    [hasNext, book.chapterCount],
  );

  const openPicker = () => {
    setPickerBook(bookOrder);
    setPickerOpen(true);
  };
  const pickChapter = (ch: number) => {
    if (pickerBook) setBookOrder(pickerBook);
    setChapter(ch);
    setPickerOpen(false);
  };

  const pickerBookObj = BIBLE_BOOKS.find((b) => b.order === pickerBook);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Pressable style={styles.titleBtn} onPress={openPicker} hitSlop={8}>
          <Text style={styles.title}>
            {bookName(book, locale)} {ch(chapter)}
          </Text>
          <Ionicons name="chevron-down" size={16} color="#8A8780" />
        </Pressable>
        <View style={styles.headActions}>
          {/* 메모가 있으면 채운 아이콘 — 적어 둔 장을 다시 찾을 수 있게 */}
          <Pressable
            onPress={() => openNote(WHOLE_CHAPTER)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('reader.note')}
          >
            <Ionicons
              name={notes[WHOLE_CHAPTER] === undefined ? 'document-text-outline' : 'document-text'}
              size={22}
              color={notes[WHOLE_CHAPTER] === undefined ? '#8A8780' : '#B91C1C'}
            />
          </Pressable>
          <Pressable onPress={() => setFontIdx((i) => (i + 1) % FONT_SIZES.length)} hitSlop={10}>
            <Text style={styles.aa}>Aa</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.subRow}>
        <Text style={styles.subtitle}>{t('reader.subtitle')}</Text>
        <View style={styles.transToggle}>
          {TRANSLATIONS.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                // 저장 실패는 화면을 막을 일이 아니다 (다음 진입에 이전 역본으로 보일 뿐)
                void updateSettings({ translation: item.id }).catch(() => undefined);
              }}
            >
              <Text style={[styles.transText, version === item.id && styles.transOn]}>{item.label}</Text>
            </Pressable>
          ))}
          {/*
            유료 역본도 같은 줄에 둔다 (FR-50). 여기서 바로 사게 하지 않고 마이페이지로 보내는
            이유: 역본 구매는 저작권 표시와 복원 버튼을 함께 보여 줘야 하고(심사 3.1.1),
            본문을 읽는 중에 결제 창을 띄우면 읽던 자리를 잃는다.
          */}
          {PAID_VERSIONS.map((item) => (
            <Pressable
              key={item.id}
              style={styles.transPaid}
              onPress={() => router.push('/account')}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} · ${t('account.versionLocked')}`}
            >
              <Ionicons
                name={ownsVersion(item.id) ? 'checkmark-circle-outline' : 'lock-closed'}
                size={11}
                color="#C4C0B8"
              />
              <Text style={styles.transText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        ref={scroller}
        contentContainerStyle={styles.content}
        onScrollEndDrag={onEndDrag}
        scrollEventThrottle={32}
        scrollEnabled={selection === null}
      >
        {error ? (
          <Text style={styles.error}>{t('reader.loadFailed')}</Text>
        ) : (
          <View {...selectResponder.panHandlers}>
            {verses.map((v) => {
            const read = readVerses.has(v.verse);
            const color = highlights[v.verse];
            const picking = selected.includes(v.verse);
            return (
              <View
                key={v.verse}
                style={[styles.verseRow, picking && styles.verseRowPicking]}
                onLayout={(event) => {
                  const { y, height } = event.nativeEvent.layout;
                  bands.current.set(v.verse, { verse: v.verse, top: y, bottom: y + height });
                }}
              >
                <Pressable onPress={() => toggleVerse(v.verse)} hitSlop={6} style={[styles.circle, read ? styles.circleOn : styles.circleOff]}>
                  <Text style={[styles.circleNum, read && styles.circleNumOn]}>{v.verse}</Text>
                </Pressable>
                {/*
                  길게 눌러 고르기를 시작하고, 그대로 끌면 여러 절이 된다 (FR-64).
                  짧게 누르는 손짓은 본문 스크롤과 겹치지 않아야 한다.
                */}
                <Pressable
                  style={styles.verseTextBox}
                  onPress={() => openNote(v.verse)}
                  onLongPress={() => startSelecting(v.verse)}
                  onPressOut={endSelecting}
                  delayLongPress={300}
                  accessibilityRole="button"
                  accessibilityLabel={t('reader.verseA11y', { verse: v.verse })}
                >
                  <Text
                    style={[
                      styles.verseText,
                      { fontSize, lineHeight: fontSize * 1.55 },
                      color !== undefined && { backgroundColor: HIGHLIGHT_FILL[color] },
                    ]}
                  >
                    {v.text}
                  </Text>
                  {/* 적어 둔 절은 표시가 남는다 — 다시 찾을 수 있어야 적어 둔 보람이 있다 */}
                  {notes[v.verse] !== undefined ? (
                    <View style={styles.noteMark}>
                      <Ionicons name="document-text" size={11} color="#B91C1C" />
                      <Text style={styles.noteMarkText} numberOfLines={1}>
                        {notes[v.verse]}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              </View>
            );
            })}
          </View>
        )}
        {error === null && verses.length > 0 ? (
          <Text style={styles.attribution}>{attributionFor(version)}</Text>
        ) : null}
        {/* 손짓은 보이지 않으므로 끝에 닿았을 때 한 줄로 알린다 — 모르는 기능은 없는 기능이다 */}
        {nudge && hasNext ? (
          <Text style={styles.nudge}>{t('reader.pullNext', { chapter: ch(chapter + 1) })}</Text>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.nav} disabled={chapter <= 1} onPress={() => setChapter((c) => Math.max(1, c - 1))}>
          <Text style={[styles.navText, chapter <= 1 && styles.navDisabled]}>‹ {ch(chapter - 1)}</Text>
        </Pressable>
        <Pressable
          style={[styles.done, chapterDone && styles.doneOn]}
          onPress={toggleChapterDone}
          accessibilityRole="switch"
          accessibilityState={{ checked: chapterDone }}
          accessibilityLabel={t('reader.markChapter')}
        >
          <View style={styles.doneTop}>
            <Ionicons
              name={chapterDone ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={16}
              color={chapterDone ? '#FFFFFF' : '#55524C'}
            />
            <Text style={[styles.doneText, chapterDone && styles.doneTextOn]}>
              {t('reader.markChapter')}
            </Text>
          </View>
          <Text style={[styles.count, chapterDone && styles.countOn]}>
            {t('reader.versesRead', {
              read: Math.min(readVerses.size, shownCount),
              total: shownCount,
            })}
          </Text>
        </Pressable>
        <Pressable style={styles.nav} disabled={chapter >= book.chapterCount} onPress={() => setChapter((c) => Math.min(book.chapterCount, c + 1))}>
          <Text style={[styles.navText, chapter >= book.chapterCount && styles.navDisabled]}>{ch(chapter + 1)} ›</Text>
        </Pressable>
      </View>

      <ChapterNoteSheet
        visible={noteAt !== null}
        title={noteTitle}
        note={noteAt === null ? null : notes[noteAt] ?? null}
        onSave={saveNote}
        onClose={() => setNoteAt(null)}
      />

      <HighlightPicker
        range={coloring}
        current={commonColor(coloringVerses, (verse) => highlights[verse])}
        onPick={pickColor}
        onClose={() => setColoring(null)}
      />

      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.pickerHead}>
            {pickerBook && pickerBook !== bookOrder ? (
              <Pressable onPress={() => setPickerBook(null)} hitSlop={10}>
                <Ionicons name="chevron-back" size={24} color="#222" />
              </Pressable>
            ) : (
              <View style={{ width: 24 }} />
            )}
            <Text style={styles.pickerTitle}>
              {pickerBook && pickerBookObj ? `${bookName(pickerBookObj, locale)} · ${t('reader.chapterSelect')}` : t('reader.bookSelect')}
            </Text>
            <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
              <Ionicons name="close" size={24} color="#222" />
            </Pressable>
          </View>

          {pickerBook == null ? (
            <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
              {BIBLE_BOOKS.map((b) => (
                <Pressable key={b.order} style={styles.bookRow} onPress={() => setPickerBook(b.order)}>
                  <Text style={styles.bookName}>{bookName(b, locale)}</Text>
                  <Text style={styles.bookMeta}>{ch(b.chapterCount)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={styles.chGrid}>
              {Array.from({ length: pickerBookObj?.chapterCount ?? 0 }, (_v, i) => i + 1).map((n) => (
                <Pressable key={n} style={styles.chCell} onPress={() => pickChapter(n)}>
                  <Text style={styles.chText}>{n}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 4 },
  titleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { fontSize: 18, fontWeight: '700', color: '#111' },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  aa: { fontSize: 17, fontWeight: '700', color: '#8A8780' },
  subRow: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#ECEAE4' },
  subtitle: { fontSize: 12, color: '#A8A59E' },
  transToggle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 8 },
  transPaid: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  transText: { fontSize: 13, color: '#A8A59E', fontWeight: '600' },
  transOn: { color: '#B91C1C' },
  content: { padding: 20, paddingBottom: 30 },
  verseRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 18 },
  circle: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 14, marginTop: 2 },
  circleOn: { backgroundColor: '#111' },
  circleOff: { borderWidth: 1.5, borderColor: '#CBC9C4' },
  circleNum: { fontSize: 12, fontWeight: '700', color: '#A8A59E' },
  circleNumOn: { color: '#FFF' },
  verseTextBox: { flex: 1 },
  verseText: { color: '#222' },
  error: { marginTop: 40, textAlign: 'center', color: '#8A8780', fontSize: 14, lineHeight: 21 },
  noteMark: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  noteMarkText: { flex: 1, fontSize: 12, color: '#8A8780' },
  verseRowPicking: { backgroundColor: '#F1EFEA', borderRadius: 8 },
  nudge: { fontSize: 13, color: '#B91C1C', textAlign: 'center', marginTop: 18 },
  attribution: { marginTop: 10, fontSize: 11, color: '#B3B0A9', textAlign: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#ECEAE4' },
  nav: { minWidth: 60 },
  navText: { fontSize: 14, color: '#222', fontWeight: '600' },
  navDisabled: { color: '#CBC9C4' },
  count: { fontSize: 11, color: '#8A8780' },
  countOn: { color: '#E8E4DC' },
  // 읽는 내내 눈에 있어야 하지만 본문을 이기면 안 된다 - 평소엔 종이색 알약, 누르면 채운다
  done: { alignItems: 'center', gap: 2, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: '#F1EFE9' },
  doneOn: { backgroundColor: '#1F1D1A' },
  doneTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  doneText: { fontSize: 13, color: '#55524C', fontWeight: '700' },
  doneTextOn: { color: '#FFFFFF' },
  missing: { padding: 24, fontSize: 16, color: '#8A8780' },
  pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#ECEAE4' },
  pickerTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  bookRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#F2F0EB' },
  bookName: { fontSize: 16, color: '#222' },
  bookMeta: { fontSize: 13, color: '#A8A59E' },
  chGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 10 },
  chCell: { width: 52, height: 52, borderRadius: 12, borderWidth: 1, borderColor: '#E5E3DE', backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  chText: { fontSize: 16, fontWeight: '600', color: '#222' },
});
