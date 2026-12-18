import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { highlightFill, type VerseRange } from './HighlightPicker';
import { attributionFor, loadChapterText } from '../lib/bibleText';
import { getDriver } from '../lib/db/database';
import { useT } from '../lib/i18n';
import { getChapterHighlights, getChapterNotes } from '../src/db/noteRepo';
import { countVerseReads, getReadVerses, setVerseRead } from '../src/db/readingRepo';
import { isChapterComplete } from '../src/domain/chapterCompletion';
import { bumpAtEnd, isAtEnd, OVER_SCROLL_IDLE } from '../src/domain/overScroll';
import type { HighlightColor } from '../src/domain/note';
import { verseAtY, versesBetween, type VerseBand } from '../src/domain/verseSelect';
import type { BibleVersion } from '../src/types/bible';
import type { VerseLine } from '../src/types/bundledBible';
import { useStyles, useColors, type Colors } from '../lib/theme';

/**
 * 읽기 화면의 한 장.
 *
 * 좌우로 넘기려면 옆 장이 **미리 올라와 있어야** 한다. 손가락을 따라 밀리는 것은 이미
 * 그려진 화면뿐이고, 넘기는 순간 본문을 읽어 오면 흰 종이가 지나간 뒤 글이 뒤늦게 뜬다.
 * 그래서 한 장을 통째로 이 컴포넌트에 담아, 부모가 세 장(이전·지금·다음)을 띄워 둔다.
 *
 * 한 장에 필요한 것(본문·읽은 절·메모·색·고르는 손짓)은 전부 여기 안에 있다. 밖으로
 * 끌어내면 세 장이 같은 상태를 나눠 쓰게 되어, 옆 장을 넘기는 동안 지금 장의 체크가
 * 깜빡인다.
 */

export interface ChapterPageProps {
  readonly width: number;
  readonly userId: string;
  readonly version: BibleVersion;
  readonly cycle: number;
  readonly bookOrder: number;
  readonly chapter: number;
  /** 이 장의 기준 절 수 (verse-counts) */
  readonly verseCount: number;
  readonly fontSize: number;
  /** 지금 보고 있는 쪽인가. 보이지 않는 쪽은 끝에서 올려도 다음 장으로 넘기지 않는다 */
  readonly active: boolean;
  readonly hasNext: boolean;
  readonly nextLabel: string;
  /** 메모·색은 프리미엄이다 (FR-22·49) */
  readonly premiumReady: boolean;
  readonly canNotes: boolean;
  readonly onNeedPremium: () => void;
  readonly onOpenNote: (verse: number) => void;
  readonly onPickRange: (range: VerseRange) => void;
  /** 고르는 중에는 부모가 좌우 넘김을 잠근다 - 끌다가 옆 장으로 넘어가면 범위가 끊긴다 */
  readonly onSelectingChange: (selecting: boolean) => void;
  /** 이 장의 절을 썼다. 부모가 '절 전부 = 장 읽음'을 맞춘다 */
  readonly onReadChanged: (chapter: number) => void;
  /** 보이는 쪽의 읽은 절 수 / 그려진 절 수. 하단 바가 이 값을 쓴다 */
  readonly onCounts: (chapter: number, read: number, shown: number) => void;
  /** 끝에서 두 번 올렸다 (FR-62) */
  readonly onBumpNext: () => void;
  /** 부모가 메모·색·장 체크를 쓴 뒤 올린다. 바뀌면 이 장도 다시 읽는다 */
  readonly refreshKey: number;
  /** 이 절로 본문을 옮긴다 */
  readonly jumpToVerse?: number | null;
  /** 같은 절을 다시 고를 수 있게, 부를 때마다 달라지는 표 */
  readonly jumpToken?: number;
}

export function ChapterPage({
  width,
  userId,
  version,
  cycle,
  bookOrder,
  chapter,
  verseCount,
  fontSize,
  active,
  hasNext,
  nextLabel,
  premiumReady,
  canNotes,
  onNeedPremium,
  onOpenNote,
  onPickRange,
  onSelectingChange,
  onReadChanged,
  onCounts,
  onBumpNext,
  refreshKey,
  jumpToVerse = null,
  jumpToken = 0,
}: ChapterPageProps) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const [verses, setVerses] = useState<VerseLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [readVerses, setReadVerses] = useState<Set<number>>(new Set());
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [highlights, setHighlights] = useState<Record<number, HighlightColor>>({});
  const [selection, setSelection] = useState<VerseRange | null>(null);
  const [nudge, setNudge] = useState(false);

  /**
   * 절마다 재어 둔 세로 띠. 글 길이가 제각각이라 계산으로는 알 수 없다.
   * 화면에 그려진 값이므로 state가 아니라 ref다 - 다시 그릴 일이 없다.
   */
  const bands = useRef<Map<number, VerseBand>>(new Map());
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  /**
   * 아직 자리를 재지 않은 절로 가라는 부탁. 본문이 늦게 오거나 한참 아래쪽 절이면 그 줄이
   * 그려지기 전이라 어디로 갈지 알 수 없다 - 그 줄이 자리를 알려줄 때 간다(onLayout).
   */
  const pendingJump = useRef<number | null>(null);

  /** 고른 절로 본문을 옮긴다. 자리를 아직 모르면 적어 두고 그 줄을 기다린다 */
  const jumpTo = useCallback((verse: number) => {
    const band = bands.current.get(verse);
    if (band === undefined) {
      pendingJump.current = verse;
      return;
    }
    pendingJump.current = null;
    // 윗여백을 조금 남긴다 - 찾아간 절이 화면 맨 위에 붙으면 앞 흐름이 보이지 않는다
    scroller.current?.scrollTo({
      y: Math.max(0, band.top - 16),
      animated: true,
    });
  }, []);

  useEffect(() => {
    // 보이지 않는 쪽은 옮기지 않는다 - 세 장이 동시에 떠 있다
    if (!active || jumpToVerse === null) return;
    jumpTo(jumpToVerse);
    // verses.length를 함께 본다: 본문이 늦게 오면 그때 다시 시도한다
  }, [active, jumpToVerse, jumpToken, verses.length, jumpTo]);
  // 길게 눌러 고르기가 시작되었는가. 그 전에는 손짓을 스크롤과 좌우 넘김에 양보한다
  const armed = useRef(false);
  const dragFrom = useRef<number | null>(null);
  const dragCenter = useRef(0);
  /**
   * 고른 범위를 ref로도 들고 있는다. 손을 떼는 순간은 state가 다시 그려지기 전일 수
   * 있어, 그때 읽은 selection이 한 박자 낡은 값일 수 있다.
   */
  const selectionRef = useRef<VerseRange | null>(null);
  const overScroll = useRef(OVER_SCROLL_IDLE);

  // 번들 본문이라 네트워크가 없다. 동기로 읽고 실패만 화면에 알린다.
  useEffect(() => {
    try {
      setVerses(loadChapterText(version, bookOrder, chapter));
      setError(null);
    } catch {
      // 내부 식별자가 섞인 메시지를 그대로 보여주지 않는다
      setVerses([]);
      setError('load');
    }
  }, [version, bookOrder, chapter]);

  useEffect(() => {
    const driver = getDriver();
    setReadVerses(new Set(getReadVerses(driver, { userId, version, cycle, bookOrder, chapter })));
    const ref = { userId, bookOrder, chapter };
    setNotes(getChapterNotes(driver, ref));
    setHighlights(getChapterHighlights(driver, ref));
  }, [userId, version, cycle, bookOrder, chapter, refreshKey]);

  // 보이지 않는 쪽으로 밀려나면 세던 손짓을 버린다 - 돌아왔을 때 한 번 만에 넘어가면 놀란다
  useEffect(() => {
    if (active) return;
    overScroll.current = OVER_SCROLL_IDLE;
    setNudge(false);
  }, [active]);

  const toggleVerse = (verse: number) => {
    const driver = getDriver();
    const ref = { userId, version, cycle, bookOrder, chapter };
    const willRead = !readVerses.has(verse);
    setVerseRead(driver, {
      ...ref,
      verse,
      read: willRead,
      now: new Date().toISOString(),
    });
    setReadVerses((prev) => {
      const next = new Set(prev);
      if (willRead) next.add(verse);
      else next.delete(verse);
      return next;
    });
    // 장 읽음 = 절 전부 읽음. 판정은 부모가 방금 쓴 DB를 세어 한다 -
    // 화면 상태로 세면 연타했을 때 한 박자 낡은 값으로 판정한다
    onReadChanged(chapter);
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
      onNeedPremium();
      return;
    }
    const band = bands.current.get(verse);
    if (band === undefined) {
      // 띠를 재지 못한 절(아직 그려지지 않음) - 끌기 없이 그 절만 받는다
      onPickRange({ from: verse, to: verse });
      return;
    }
    armed.current = true;
    dragFrom.current = verse;
    dragCenter.current = (band.top + band.bottom) / 2;
    selectionRef.current = { from: verse, to: verse };
    setSelection(selectionRef.current);
    onSelectingChange(true);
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
    onSelectingChange(false);
    if (picked !== null) onPickRange(picked);
  };

  const selected = useMemo(
    () => (selection === null ? [] : versesBetween(selection.from, selection.to)),
    [selection],
  );

  /**
   * 끌어서 고르기. 길게 누른 뒤에만(armed) 손짓을 가져온다 - 그 전에 가져오면
   * 본문을 위아래로도, 좌우로도 넘길 수 없다.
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
          onSelectingChange(false);
          if (picked !== null) onPickRange(picked);
        },
        onPanResponderTerminate: () => {
          armed.current = false;
          dragFrom.current = null;
          selectionRef.current = null;
          setSelection(null);
          onSelectingChange(false);
        },
        // 고르는 중에는 스크롤에 빼앗기지 않는다 - 빼앗기면 범위가 중간에서 끊긴다
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [onPickRange, onSelectingChange],
  );

  const onEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!active) return;
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      if (!isAtEnd(contentOffset.y, contentSize.height, layoutMeasurement.height)) {
        // 끝에서 벗어나면 센 것을 버린다 - 위에서 올린 손짓과 섞이면 안 된다
        overScroll.current = OVER_SCROLL_IDLE;
        setNudge(false);
        return;
      }
      if (!hasNext) return;
      const result = bumpAtEnd(overScroll.current, Date.now());
      overScroll.current = result.state;
      setNudge(result.state.count > 0);
      if (result.advance) onBumpNext();
    },
    [active, hasNext, onBumpNext],
  );

  const shownCount = verses.length > 0 ? verses.length : verseCount;
  const readCount = Math.min(readVerses.size, shownCount);

  // 보이는 쪽의 수만 올린다 - 옆 장이 올라오며 하단 바를 덮어쓰면 안 된다
  useEffect(() => {
    if (!active) return;
    onCounts(chapter, readCount, shownCount);
  }, [active, chapter, readCount, shownCount, onCounts]);

  return (
    <ScrollView
      ref={scroller}
      style={{ width }}
      contentContainerStyle={styles.content}
      onScrollEndDrag={onEndDrag}
      scrollEventThrottle={32}
      scrollEnabled={selection === null}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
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
                  bands.current.set(v.verse, {
                    verse: v.verse,
                    top: y,
                    bottom: y + height,
                  });
                  // 기다리던 절이 방금 자리를 알려 주었다
                  if (pendingJump.current === v.verse) {
                    pendingJump.current = null;
                    scroller.current?.scrollTo({
                      y: Math.max(0, y - 16),
                      animated: true,
                    });
                  }
                }}
              >
                <Pressable
                  onPress={() => toggleVerse(v.verse)}
                  hitSlop={6}
                  style={[styles.circle, read ? styles.circleOn : styles.circleOff]}
                >
                  <Text style={[styles.circleNum, read && styles.circleNumOn]}>{v.verse}</Text>
                </Pressable>
                {/*
                  길게 눌러 고르기를 시작하고, 그대로 끌면 여러 절이 된다 (FR-64).
                  짧게 누르는 손짓은 본문 스크롤과 겹치지 않아야 한다.
                */}
                <Pressable
                  style={styles.verseTextBox}
                  onPress={() => onOpenNote(v.verse)}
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
                      color !== undefined && {
                        backgroundColor: highlightFill(c)[color],
                      },
                    ]}
                  >
                    {v.text}
                  </Text>
                  {/* 적어 둔 절은 표시가 남는다 - 다시 찾을 수 있어야 적어 둔 보람이 있다 */}
                  {notes[v.verse] !== undefined ? (
                    <View style={styles.noteMark}>
                      <Ionicons name="document-text" size={11} color={c.accent} />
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
      {/* 손짓은 보이지 않으므로 끝에 닿았을 때 한 줄로 알린다 - 모르는 기능은 없는 기능이다 */}
      {nudge && hasNext ? (
        <Text style={styles.nudge}>{t('reader.pullNext', { chapter: nextLabel })}</Text>
      ) : null}
      {/* 읽은 절 수는 하단 바가 센다. 여기서는 접근성에만 남긴다 */}
      <Text
        style={styles.srOnly}
        accessibilityLabel={t('reader.versesRead', {
          read: readCount,
          total: shownCount,
        })}
      />
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 30 },
    verseRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginBottom: 18,
    },
    verseRowPicking: { backgroundColor: c.surfaceAlt, borderRadius: 8 },
    circle: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 14,
      marginTop: 2,
    },
    circleOn: { backgroundColor: c.text },
    circleOff: { borderWidth: 1.5, borderColor: c.borderStrong },
    circleNum: { fontSize: 12, fontWeight: '700', color: c.faint },
    circleNumOn: { color: c.onAccent },
    verseTextBox: { flex: 1 },
    verseText: { color: c.textSoft },
    error: {
      marginTop: 40,
      textAlign: 'center',
      color: c.muted,
      fontSize: 14,
      lineHeight: 21,
    },
    noteMark: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 6,
    },
    noteMarkText: { flex: 1, fontSize: 12, color: c.muted },
    nudge: {
      fontSize: 13,
      color: c.accent,
      textAlign: 'center',
      marginTop: 18,
    },
    attribution: {
      marginTop: 10,
      fontSize: 11,
      color: c.faint,
      textAlign: 'center',
    },
    srOnly: { height: 0 },
  });
