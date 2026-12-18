import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { BookDotRow, type RangeStart } from '../BookDotRow';
import { labelFor } from '../../lib/bibleText';
import { useLocale, useT } from '../../lib/i18n';
import type { CheckUnit } from '../../lib/settings';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { goalFromSettings } from '../../lib/settings';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { goalBookOrders } from '../../src/domain/goal';
import { focusGenre, locksOutsideGoal } from '../../src/domain/trackerFocus';
import { useStyles, useColors, type Colors } from '../../lib/theme';

const GENRES = BIBLE_BOOKS.reduce<string[]>((acc, b) => {
  if (!acc.includes(b.genre)) acc.push(b.genre);
  return acc;
}, []);

function countRead(mask: string): number {
  let read = 0;
  for (const flag of mask) if (flag === '1') read += 1;
  return read;
}

/**
 * 66권을 장·절로 체크하는 격자 — '기록' 탭의 두 보기 가운데 하나 (app/(tabs)/records.tsx).
 *
 * 제목과 보기 전환은 탭이 들고 있다. 단위 선택과 범위 모드는 이 보기에만 딸린 것이라
 * 여기 남는다.
 */
export function GridBody() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const locale = useLocale();
  const { cycle, isRead, readKeys, settings, version, setCheckUnit } = useReadingStore();
  // 로그아웃하면 화면이 게스트 영역으로 바뀌어 격자가 텅 빈다. 기록은 계정 아래 그대로
  // 있는데 빈 격자는 아무 말도 하지 않아, 사람은 기록을 잃은 것으로 본다
  const signedOut = useReadingStore((s) => s.userId === GUEST && s.otherAccountData);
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

  // ── 지금 목표의 범위 (FR-57) ──
  const goal = useMemo(() => goalFromSettings(settings), [settings]);
  const scope = useMemo(() => {
    const orders = goalBookOrders(goal, BIBLE_BOOKS);
    return {
      inGoal: new Set(orders),
      locks: locksOutsideGoal({ goalOrders: orders, books: BIBLE_BOOKS }),
      focus: focusGenre({ goalOrders: orders, books: BIBLE_BOOKS }),
    };
  }, [goal]);

  // 섹션마다 제 y를 적어 둔다 — 목표 섹션을 맨 위로 올리기 위해서다
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef<Map<string, number>>(new Map());
  /**
   * 아직 올려야 할 차례가 남아 있는가.
   *
   * 올리는 일과 재는 일의 순서가 정해져 있지 않다 — 단위를 바꾸면 줄 높이가 통째로 달라져
   * 적어 둔 자리가 쓸모없어지는데, 새 자리는 다시 그려진 **뒤에야** 알 수 있다. 그래서
   * "올려야 한다"는 뜻만 세워 두고, 목표 섹션이 제 자리를 재는 순간 그 자리에서 올린다.
   */
  const pendingFocus = useRef(true);

  /**
   * 잰 자리의 열쇠에 단위가 들어간다. 장 단위와 절 단위는 한 권이 차지하는 높이가 달라,
   * 한쪽에서 잰 자리로 다른 쪽을 스크롤하면 같은 숫자가 전혀 다른 곳을 가리킨다 —
   * 시편으로 가야 할 화면이 창세기에 머문다. 열쇠를 나눠 두면 낡은 값을 읽을 길이 없다
   * (effect로 지우는 방법은 쓰지 않는다 — 재는 일과 effect의 순서가 정해져 있지 않다).
   */
  const measureKey = useCallback(
    (genre: string): string => `${byChapter ? 'chapter' : 'verse'}:${genre}`,
    [byChapter],
  );

  const scrollToFocus = useCallback((): boolean => {
    const target = scope.focus === null ? undefined : sectionY.current.get(measureKey(scope.focus));
    if (target === undefined) return false;
    // 섹션 제목이 잘리지 않도록 조금 위에서 멈춘다
    scroller.current?.scrollTo({
      y: Math.max(0, target - 12),
      animated: false,
    });
    return true;
  }, [scope.focus, measureKey]);

  const onSectionLayout = useCallback(
    (genre: string) =>
      (event: LayoutChangeEvent): void => {
        sectionY.current.set(measureKey(genre), event.nativeEvent.layout.y);
        // 목표 섹션이 제 자리를 재는 순간이 올릴 수 있는 가장 이른 때다
        if (pendingFocus.current && genre === scope.focus) {
          pendingFocus.current = false;
          scrollToFocus();
        }
      },
    [scope.focus, scrollToFocus, measureKey],
  );

  // 탭을 누를 때마다 목표 섹션으로 올린다. 그 뒤 사용자가 스크롤하는 것은 막지 않는다 —
  // 다른 섹션을 둘러볼 수 있어야 한다는 것이 이 화면의 약속이다
  useFocusEffect(
    useCallback(() => {
      // 이미 재어 둔 자리가 있으면 그 자리에서 올리고, 없으면 재는 쪽에 맡긴다
      pendingFocus.current = !scrollToFocus();
    }, [scrollToFocus]),
  );

  const notifyLocked = useCallback(() => {
    Alert.alert(t('tracker.lockedTitle'), t('tracker.lockedBody'), [
      { text: t('tracker.lockedStay'), style: 'cancel' },
      {
        text: t('tracker.lockedChangeGoal'),
        onPress: () => router.push('/goal'),
      },
    ]);
  }, [t, router]);

  const changeUnit = (unit: CheckUnit) => {
    if (unit === 'verse' && !canVerseUnit) {
      router.push({ pathname: '/premium', params: { reason: 'verseUnit' } });
      return;
    }
    // 절 단위에서는 점을 눌러 절 그리드로 들어간다 — 잡아 둔 범위는 뜻을 잃는다
    setRange(null);
    // 단위가 바뀌면 줄 높이가 달라져 지금 보고 있는 자리가 흐트러진다. 목표 섹션으로
    // 다시 올린다 — 시편을 세다가 장 단위로 바꿨는데 창세기가 보이면 안 된다
    pendingFocus.current = true;
    setCheckUnit(unit).catch(() => Alert.alert(t('common.saveFailed')));
  };

  return (
    <>
      {/*
        단위 선택은 화면에 **고정**이다. 스크롤 속에 두었더니 목표 섹션으로 자동 스크롤되는
        순간 화면 밖으로 밀려, 지금 장을 세는지 절을 세는지 알 수 없고 절 단위라는 것이
        있다는 사실조차 보이지 않았다.
      */}
      <View style={styles.head}>
        <View style={styles.headTop}>
          <View style={styles.segment}>
            <Pressable
              style={[styles.segmentBtn, !byChapter && styles.segmentBtnOn]}
              onPress={() => changeUnit('verse')}
              accessibilityRole="tab"
              accessibilityState={{ selected: !byChapter }}
            >
              <Text style={[styles.segmentText, !byChapter && styles.segmentTextOn]}>
                {t('tracker.unitVerse')}
              </Text>
              {/* 절 단위가 프리미엄이라는 것을 버튼이 말한다 — 눌러 보기 전에 알 수 있게 */}
              {!canVerseUnit && <Ionicons name="lock-closed" size={11} color={c.accent} />}
            </Pressable>
            <Pressable
              style={[styles.segmentBtn, byChapter && styles.segmentBtnOn]}
              onPress={() => changeUnit('chapter')}
              accessibilityRole="tab"
              accessibilityState={{ selected: byChapter }}
            >
              <Text style={[styles.segmentText, byChapter && styles.segmentTextOn]}>
                {t('tracker.unitChapter')}
              </Text>
            </Pressable>
          </View>
          {byChapter ? (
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
          ) : null}
        </View>
        {/* 회차와 역본 — 읽음 기록은 역본별이라 어느 진도를 보고 있는지 밝힌다 */}
        <Text style={styles.sub} numberOfLines={1}>
          {t(byChapter ? 'tracker.unitNowChapter' : 'tracker.unitNowVerse', {
            n: cycle,
            version: labelFor(version),
          })}
        </Text>
      </View>

      <ScrollView ref={scroller} contentContainerStyle={styles.content}>
        {signedOut ? (
          <Pressable
            style={styles.recall}
            onPress={() => router.push('/auth')}
            accessibilityRole="button"
            accessibilityLabel={`${t('tracker.recallBody')} · ${t('auth.signIn')}`}
          >
            <Ionicons name="cloud-outline" size={18} color={c.muted} />
            <Text style={styles.recallText}>
              {t('tracker.recallBody')} <Text style={styles.recallLink}>{t('auth.signIn')}</Text>
            </Text>
          </Pressable>
        ) : null}

        <Text style={styles.hint}>
          {byChapter
            ? t(rangeMode ? 'tracker.rangeHint' : 'tracker.dragHint')
            : t('tracker.verseHint')}
        </Text>

        {GENRES.map((genre) => {
          const books = BIBLE_BOOKS.filter((b) => b.genre === genre);
          const total = books.reduce((sum, b) => sum + b.chapterCount, 0);
          const read = books.reduce((sum, b) => sum + countRead(masks.get(b.order) ?? ''), 0);
          const hasGoalBook = books.some((b) => scope.inGoal.has(b.order));
          // 열쇠에 단위가 들어가 단위를 바꾸면 섹션이 새로 붙는다 — 새로 붙은 것은 반드시
          // 제 자리를 재므로(onLayout), 목표 섹션이 맨 위라 y가 그대로인 경우에도 올려야 할
          // 차례가 영영 오지 않는 일이 없다
          return (
            <View key={measureKey(genre)} style={styles.genre} onLayout={onSectionLayout(genre)}>
              <View style={styles.genreHead}>
                <View style={styles.genreTitleBox}>
                  <Text style={styles.genreTitle}>{genre}</Text>
                  {scope.locks && hasGoalBook && (
                    <Text style={styles.goalBadge}>{t('tracker.goalBadge')}</Text>
                  )}
                </View>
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
                  locked={scope.locks && !scope.inGoal.has(book.order)}
                  onLocked={notifyLocked}
                />
              ))}
            </View>
          );
        })}
      </ScrollView>
    </>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    head: {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 8,
    },
    headTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    // 위 여백은 8 - 기록 탭 머리와 칩 줄 사이와 같은 값이다. 좌우 20을 그대로
    // 쓰려고 padding 하나로 두었더니 칩 줄 아래만 20이 되어 혼자 넓었다
    // (이 본문은 app/(tabs)/records.tsx에서만 쓴다).
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
    sub: { fontSize: 13, color: c.muted },
    segment: {
      flexDirection: 'row',
      backgroundColor: c.surfaceAlt,
      borderRadius: 10,
      padding: 3,
    },
    segmentBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 8,
    },
    segmentBtnOn: { backgroundColor: c.surface },
    segmentText: { fontSize: 13, fontWeight: '600', color: c.muted },
    segmentTextOn: { color: c.text },
    hint: { fontSize: 12, color: c.faint, marginBottom: 4, lineHeight: 18 },
    // 경고가 아니라 안내다 - 붉은색을 쓰면 뭔가 잘못된 줄 안다
    recall: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: c.surfaceAlt,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 12,
    },
    recallText: { flex: 1, fontSize: 13, lineHeight: 19, color: c.textBody },
    recallLink: { color: c.accentSoft, fontWeight: '700' },
    rangeBtn: {
      alignSelf: 'flex-start',
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: c.surfaceAlt,
    },
    rangeBtnOn: { backgroundColor: c.text },
    rangeBtnText: { fontSize: 13, fontWeight: '600', color: c.muted },
    rangeBtnTextOn: { color: c.onAccent },
    genre: { marginBottom: 26 },
    genreHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      marginBottom: 6,
    },
    genreTitleBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    goalBadge: {
      fontSize: 11,
      fontWeight: '700',
      color: c.accent,
      backgroundColor: c.accentBg,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    genreTitle: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
    },
    genreCount: { fontSize: 12, color: c.faint },
  });
