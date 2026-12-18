import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChapterNoteSheet } from '../../../components/ChapterNoteSheet';
import { ChapterPage } from '../../../components/ChapterPage';
import { HighlightPicker, type VerseRange } from '../../../components/HighlightPicker';
import { TRANSLATIONS } from '../../../lib/bibleText';
import { getDriver } from '../../../lib/db/database';
import { bookName, useLocale, useT } from '../../../lib/i18n';
import { goalFromSettings } from '../../../lib/settings';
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
import { countVerseReads } from '../../../src/db/readingRepo';
import { isChapterComplete } from '../../../src/domain/chapterCompletion';
import { effectiveGoal, goalBooks } from '../../../src/domain/goal';
import { filterBooks } from '../../../src/domain/bookSearch';
import { neighborBooks, readingSequence } from '../../../src/domain/readingOrder';
import { advanceAfterRead } from '../../../src/domain/readerAdvance';
import { commonColor, versesBetween } from '../../../src/domain/verseSelect';
import type { HighlightColor } from '../../../src/domain/note';
import { PAID_VERSIONS } from '../../../src/domain/versionCatalog';
import { useStyles, useColors, type Colors } from '../../../lib/theme';

const FONT_SIZES = [16, 18, 21];

/**
 * '이 장 다 읽음'을 누르고 다음 장으로 넘어가기까지.
 *
 * 곧바로 밀면 방금 누른 것이 먹었는지 보이지 않는다. 체크가 차는 것을 한 번 보고 나서
 * 넘어가야 사람이 제 손으로 넘긴 것처럼 느낀다.
 */
const ADVANCE_DELAY_MS = 260;

/**
 * 읽기 화면.
 *
 * 장은 **좌우로 넘긴다**. 예전에는 끝까지 내린 뒤 한 번 더 올리면 본문이 그 자리에서
 * 교체되고 스크롤이 맨 위로 순간이동했다 - 손짓과 화면이 이어지지 않아 뚝 끊겼다.
 * 지금은 이전·지금·다음 장을 나란히 띄워 두고 손가락을 따라 밀리게 한다. 종이책을
 * 넘기는 것과 같은 방향이고, 넘기는 동안 다음 장의 글이 이미 보인다.
 *
 * 끝에서 두 번 올려 넘기는 손짓(FR-62)도 그대로 둔다. 한 손으로 읽는 사람에게는
 * 그쪽이 더 편하고, 이제는 그 경우에도 화면이 미끄러져 넘어간다.
 *
 * 한 장을 그리는 일은 ChapterPage가 한다 - 세 장이 동시에 떠 있으므로, 본문·읽은 절·
 * 메모·색·고르는 손짓은 장마다 따로 있어야 한다.
 */
export default function ReaderScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{
    order: string;
    chapter: string;
    verse?: string;
  }>();
  const { width } = useWindowDimensions();

  const t = useT();
  const locale = useLocale();
  const ch = (n: number) => (locale === 'en' ? `${n}` : `${n}장`);
  // 역본은 스토어 한 곳에서만 고른다 — 읽음 기록이 역본별이므로 본문과 점이 어긋나면 안 된다
  const { userId, version, cycle, isRead, toggle, setChapterUnit, updateSettings, settings } =
    useReadingStore();
  const [bookOrder, setBookOrder] = useState(Number(params.order) || 1);
  const [chapter, setChapter] = useState(Number(params.chapter) || 1);
  const [fontIdx, setFontIdx] = useState(1);

  // 메모·하이라이트는 프리미엄이다(FR-22·49). 판정이 끝나기 전에는 잠금으로 보내지 않는다.
  const premiumReady = usePremiumStore((s) => s.ready);
  const canNotes = usePremiumStore((s) => s.can('notes'));
  const ownsVersion = usePremiumStore((s) => s.ownsVersion);
  // 맞춤 범위는 프리미엄이라, 권한이 없으면 홈과 같이 성경 완독으로 되돌려 본다 (FR-24·49)
  const canCustomGoal = usePremiumStore((s) => s.can('customGoal'));

  /** 지금 장의 메모들. 열쇠는 절 번호, 0은 장 전체 메모 (FR-65) */
  const [notes, setNotes] = useState<Record<number, string>>({});
  /** 메모장을 열어 둔 자리. null이면 닫힘, 0이면 장 전체 메모 */
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [highlights, setHighlights] = useState<Record<number, HighlightColor>>({});
  /** 색을 고를 절 범위 */
  const [coloring, setColoring] = useState<VerseRange | null>(null);
  /** 끌어서 고르는 중 - 그동안은 좌우 넘김을 잠근다 */
  const [selecting, setSelecting] = useState(false);
  /** 하단 바가 보여 줄 수. 보이는 쪽이 올려 준다 */
  const [counts, setCounts] = useState({ chapter: 0, read: 0, shown: 0 });
  /** 메모·색·장 체크를 쓴 뒤 올린다. 떠 있는 세 장이 이 값을 보고 다시 읽는다 */
  const [refreshKey, setRefreshKey] = useState(0);
  const bumpRefresh = useCallback(() => setRefreshKey((n) => n + 1), []);

  // 책/장 선택 모달
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerBook, setPickerBook] = useState<number | null>(null);
  /** 책 고르기 칸에 친 말 */
  const [bookQuery, setBookQuery] = useState('');
  /** 절 고르기 창 */
  const [verseOpen, setVerseOpen] = useState(false);
  /**
   * 옮겨 갈 절. 같은 절을 다시 골라도 본문이 움직이도록 누를 때마다 token을 올린다 -
   * 값만 보면 "3절"에서 "3절"로는 바뀐 것이 없어 아무 일도 일어나지 않는다.
   */
  const [jump, setJump] = useState<{ verse: number; token: number } | null>(() => {
    // 찾기 결과에서 들어오면 그 절로 간다 (/reader/34/1?verse=7)
    const verse = Number(params.verse);
    return Number.isFinite(verse) && verse > 0 ? { verse, token: 1 } : null;
  });

  const pager = useRef<FlatList<number>>(null);
  /** 다 읽음을 누른 뒤 넘기기까지 기다리는 중인 타이머 */
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 이 화면이 맨 앞에 있는가. 축하 화면이 위에 뜨면 false가 된다 */
  const onTop = useRef(true);
  /** 넘기기로 했지만 아직 못 넘긴 장. 돌아올 때 이어서 넘긴다 */
  const heldAdvance = useRef<number | null>(null);

  const cancelAdvance = useCallback(() => {
    if (advanceTimer.current === null) return;
    clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  }, []);

  // 화면을 떠나면 예약된 넘김도 거둔다 - 없어진 화면을 밀 수는 없다
  useEffect(() => cancelAdvance, [cancelAdvance]);
  const book = BIBLE_BOOKS.find((b) => b.order === bookOrder);
  const valid = book !== undefined && chapter >= 1 && chapter <= book.chapterCount;

  // 머리글과 메모장이 쓸 값은 **보고 있는 장**의 것이다. 장을 그리는 일은 ChapterPage가
  // 따로 하지만, 이쪽도 같은 것을 읽어야 머리글의 메모 표시와 색 고르기가 맞는다
  useEffect(() => {
    if (!valid) return;
    const ref = { userId, bookOrder, chapter };
    setNotes(getChapterNotes(getDriver(), ref));
    setHighlights(getChapterHighlights(getDriver(), ref));
  }, [valid, userId, bookOrder, chapter, refreshKey]);

  const chapters = useMemo(
    () => Array.from({ length: book?.chapterCount ?? 0 }, (_v, i) => i + 1),
    [book?.chapterCount],
  );

  /*
    권의 끝에서 어디로 갈지는 목표의 읽기 차례가 정한다 - 나훔과 하박국을 고른 사람에게
    나훔 다음은 하박국이지, 정경의 스바냐가 아니다. 홈과 같은 방식으로 차례를 세운다.
  */
  const sequence = useMemo(() => {
    const goal = effectiveGoal(goalFromSettings(settings), canCustomGoal);
    return readingSequence(
      BIBLE_BOOKS,
      goalBooks(goal, BIBLE_BOOKS),
      settings.order,
      settings.customOrder,
    );
  }, [
    settings.goalKind,
    settings.goalPreset,
    settings.goalBooks,
    settings.goalDays,
    settings.goalStartedOn,
    settings.order,
    settings.customOrder,
    canCustomGoal,
  ]);
  const { prev: prevBook, next: nextBook } = useMemo(
    () => neighborBooks(sequence, BIBLE_BOOKS, bookOrder),
    [sequence, bookOrder],
  );

  const goToChapter = useCallback(
    (next: number, animated = true) => {
      if (book === undefined) return;
      /*
        권의 끝을 넘어서면 다음 권으로 건너간다. 예전에는 여기서 장을 가둬 두었는데,
        그러면 나훔을 다 읽은 사람이 홈으로 나갔다 다시 들어와야 하박국을 폈다 -
        읽던 흐름이 거기서 끊긴다.

        책이 바뀌면 페이저는 통째로 다시 걸리며(key) 그 장에서 열리므로, 자리를 미는 대신
        책과 장을 함께 적어 주면 된다 (장 고르기 모달이 쓰는 길과 같다).
      */
      if (next > book.chapterCount) {
        if (nextBook === null) return;
        setBookOrder(nextBook.order);
        setChapter(1);
        return;
      }
      if (next < 1) {
        if (prevBook === null) return;
        setBookOrder(prevBook.order);
        setChapter(prevBook.chapterCount);
        return;
      }
      setChapter(next);
      pager.current?.scrollToIndex({ index: next - 1, animated });
    },
    [book, nextBook, prevBook],
  );

  /*
    한 박자 뒤에 넘긴다. 바로 밀면 방금 누른 체크가 켜지는 것을 못 보고 화면이 바뀐다.

    화면이 맨 앞에 없으면(배지나 완독 축하가 위에 떠 있으면) 미뤄 두었다가 돌아올 때
    넘긴다. 가려진 화면은 목록이 붙어 있지 않아 지금 밀어 봐야 그 밀기가 버려지고,
    돌아와 보면 다 읽은 장에 그대로 머물러 있었다.
  */
  const scheduleAdvance = useCallback(
    (next: number) => {
      cancelAdvance();
      advanceTimer.current = setTimeout(() => {
        advanceTimer.current = null;
        if (!onTop.current) {
          heldAdvance.current = next;
          return;
        }
        goToChapter(next);
      }, ADVANCE_DELAY_MS);
    },
    [cancelAdvance, goToChapter],
  );

  // 화면으로 돌아오면 미뤄 둔 넘김을 이어서 한다
  useFocusEffect(
    useCallback(() => {
      onTop.current = true;
      const held = heldAdvance.current;
      if (held !== null) {
        heldAdvance.current = null;
        scheduleAdvance(held);
      }
      return () => {
        onTop.current = false;
      };
    }, [scheduleAdvance]),
  );

  /** 지금 권의 마지막 장. 책을 못 찾았으면 null */
  const bookEnd = book?.chapterCount ?? null;

  /*
    넘길 쪽들. 마지막 장 뒤에 "다음 권" 쪽을 하나 덧붙인다 - 끝 장에서 옆으로 밀면 아무
    일도 일어나지 않아, 읽던 사람이 홈으로 나갔다 들어와야 했다. 앞쪽에는 덧붙이지 않는다:
    장 번호가 곧 자리(index + 1)라는 셈이 어긋나면 넘김·되돌림이 모두 한 칸씩 밀린다.
    뒤로 권을 건너가는 길은 아래 ‹ 단추가 맡는다.
  */
  const pages = useMemo(
    () => (bookEnd !== null && nextBook !== null ? [...chapters, bookEnd + 1] : chapters),
    [chapters, bookEnd, nextBook],
  );

  /** 읽기 차례의 다음 권 첫 장을 편다 */
  const crossToNextBook = useCallback(() => {
    if (nextBook === null) return;
    setBookOrder(nextBook.order);
    setChapter(1);
  }, [nextBook]);

  /** 넘김이 멎은 자리가 곧 지금 장이다 */
  const onPageEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // 손으로 넘겼으면 예약된 자동 넘김은 거둔다 - 한 번 눌러 두 장이 지나가면 안 된다
      cancelAdvance();
      const index = Math.round(event.nativeEvent.contentOffset.x / width);
      /*
        마지막 장 뒤에 "다음 권" 쪽을 한 장 덧붙여 두었다(pages). 거기까지 밀었다는 것은
        계속 읽겠다는 뜻이므로 다음 권을 편다. 장 번호로 적어 두면 안 된다 - 없는 장이라
        한 박자 동안 "장을 찾을 수 없습니다"가 비친다.
      */
      if (bookEnd !== null && index + 1 > bookEnd) {
        crossToNextBook();
        return;
      }
      setChapter(index + 1);
    },
    [width, cancelAdvance, bookEnd, crossToNextBook],
  );

  const handleCounts = useCallback((target: number, read: number, shown: number) => {
    // 같은 값이면 그대로 둔다 - 올릴 때마다 새 객체를 넣으면 세 장이 서로를 다시 그린다
    setCounts((prev) =>
      prev.chapter === target && prev.read === read && prev.shown === shown
        ? prev
        : { chapter: target, read, shown },
    );
  }, []);

  /**
   * 절을 쓴 뒤 '장 읽음 = 절 전부 읽음'을 맞춘다.
   *
   * 판정은 화면 상태가 아니라 방금 쓴 DB를 센다 - 연타로 화면이 한 박자 밀려도 어긋나지
   * 않는다. 어느 장에서 눌렀는지는 그 장이 알려 준다(넘기는 중이면 이쪽의 chapter가 낡다).
   */
  const handleReadChanged = useCallback(
    (target: number) => {
      const current = BIBLE_BOOKS.find((b) => b.order === bookOrder);
      const verseCount = current?.verses[target - 1];
      if (verseCount === undefined) return;
      const ref = { userId, version, cycle, bookOrder, chapter: target };
      const allRead = isChapterComplete(countVerseReads(getDriver(), ref), verseCount);
      if (allRead !== isRead(bookOrder, target)) toggle(bookOrder, target);
    },
    [userId, version, cycle, bookOrder, isRead, toggle],
  );

  const needPremium = useCallback(() => {
    router.push({ pathname: '/premium', params: { reason: 'notes' } });
  }, [router]);

  /** verse가 0이면 장 전체 메모, 1 이상이면 그 절의 메모를 연다 */
  const openNote = useCallback(
    (verse: number) => {
      if (!premiumReady) return;
      if (!canNotes) {
        needPremium();
        return;
      }
      setNoteAt(verse);
    },
    [premiumReady, canNotes, needPremium],
  );

  if (!valid || book === undefined) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.missing}>{t('reader.notFound')}</Text>
      </SafeAreaView>
    );
  }

  // 장 완독 기준은 번들 역본 중 최소 절 수(verse-counts). 역본에 따라 실제 표시 절 수가 더 많을 수 있다.
  const verseCount = book.verses[chapter - 1]!;
  const shownCount = counts.chapter === chapter && counts.shown > 0 ? counts.shown : verseCount;
  const readCount = counts.chapter === chapter ? counts.read : 0;
  const fontSize = FONT_SIZES[fontIdx]!;
  /*
    끝 장에서는 다음 권의 이름을 내건다 - "다음 장"이 없다고 길이 끊긴 것은 아니다.
    차례의 마지막 권이면 그때는 정말 없으므로 흐려 둔다.
  */
  const hasNext = chapter < book.chapterCount || nextBook !== null;
  const hasPrev = chapter > 1 || prevBook !== null;
  const nextLabel =
    chapter < book.chapterCount ? ch(chapter + 1) : nextBook ? bookName(nextBook, locale) : '';
  const prevLabel = chapter > 1 ? ch(chapter - 1) : prevBook ? bookName(prevBook, locale) : '';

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
    const done = !chapterDone;
    setChapterUnit(bookOrder, chapter, done);
    bumpRefresh();
    /*
      다 읽었다고 눌렀으면 다음 장을 펴 준다. 다 읽은 사람이 다음에 할 일은 하나뿐인데,
      그걸 또 손으로 찾게 하면 읽던 흐름이 거기서 끊긴다.

      해제할 때는 넘기지 않는다 - 잘못 눌러 되돌리는 길이고, 되돌리자마자 화면이 움직이면
      무엇을 되돌렸는지 보이지 않는다. 책의 마지막 장이면 읽기 차례의 다음 권 첫 장을 편다.
    */
    const next = advanceAfterRead({
      done,
      chapter,
      chapterCount: book.chapterCount,
      hasNextBook: nextBook !== null,
    });
    if (next === null) return;
    scheduleAdvance(next);
  };

  const saveNote = (body: string) => {
    if (noteAt === null) return;
    const ref = { userId, bookOrder, chapter };
    setChapterNote(getDriver(), {
      ...ref,
      verse: noteAt,
      body,
      now: new Date().toISOString(),
    });
    // 저장소가 정규화(공백 정리·길이 자르기)한 결과를 그대로 다시 읽는다 —
    // 화면이 들고 있는 초안과 DB가 어긋나면 다음에 열 때 글이 달라 보인다
    setNotes(getChapterNotes(getDriver(), ref));
    bumpRefresh();
    setNoteAt(null);
  };

  const coloringVerses = coloring === null ? [] : versesBetween(coloring.from, coloring.to);

  const pickColor = (color: HighlightColor | null) => {
    const ref = { userId, bookOrder, chapter };
    const now = new Date().toISOString();
    for (const verse of coloringVerses) {
      setVerseHighlight(getDriver(), { ...ref, verse, color, now });
    }
    setHighlights(getChapterHighlights(getDriver(), ref));
    bumpRefresh();
    setColoring(null);
  };

  // 무엇에 적는 메모인지 제목이 말해 준다 — 장 메모와 절 메모가 같은 창을 쓴다
  const noteTitle =
    noteAt === null || noteAt === WHOLE_CHAPTER
      ? `${bookName(book, locale)} ${ch(chapter)}`
      : `${bookName(book, locale)} ${ch(chapter)} ${locale === 'en' ? `:${noteAt}` : `${noteAt}절`}`;

  const openPicker = () => {
    setPickerBook(bookOrder);
    setBookQuery('');
    setPickerOpen(true);
  };

  /** 고른 절로 본문을 옮긴다 */
  const pickVerse = (verse: number) => {
    setVerseOpen(false);
    setJump((prev) => ({ verse, token: (prev?.token ?? 0) + 1 }));
  };
  const pickChapter = (n: number) => {
    setPickerOpen(false);
    // 책이 바뀌면 페이저가 통째로 다시 걸리며(key) 그 장에서 열린다.
    // 같은 책 안이면 다시 걸리지 않으므로 이쪽에서 밀어 줘야 한다 - 밀지 않으면
    // 머리글만 그 장을 가리키고 본문은 보던 자리에 남는다
    if (pickerBook && pickerBook !== bookOrder) {
      setBookOrder(pickerBook);
      setChapter(n);
      return;
    }
    goToChapter(n, false);
  };

  const pickerBookObj = BIBLE_BOOKS.find((b) => b.order === pickerBook);
  const filtered = filterBooks(BIBLE_BOOKS, bookQuery);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Pressable style={styles.titleBtn} onPress={openPicker} hitSlop={8}>
          <Text style={styles.title}>
            {bookName(book, locale)} {ch(chapter)}
          </Text>
          <Ionicons name="chevron-down" size={16} color={c.muted} />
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
              color={notes[WHOLE_CHAPTER] === undefined ? c.muted : c.accent}
            />
          </Pressable>
          <Pressable
            onPress={() => router.push('/search')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('search.title')}
          >
            <Ionicons name="search-outline" size={22} color={c.muted} />
          </Pressable>
          {/* 제목은 책·장, 이 단추는 절 - 길게 읽다가 찾던 구절로 바로 가게 한다 */}
          <Pressable
            onPress={() => setVerseOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('reader.verseSelect')}
          >
            <Ionicons name="list-outline" size={22} color={c.muted} />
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
              <Text style={[styles.transText, version === item.id && styles.transOn]}>
                {item.label}
              </Text>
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
                color={c.dim}
              />
              <Text style={styles.transText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/*
        책이 바뀌면 통째로 새로 건다(key) — 장 수가 달라지므로 가로 자리를 다시 재야 한다.
        세 장만 올려 둔다: 시편 150장을 모두 그리면 들어오는 데만 한참이 걸린다.
      */}
      <FlatList
        key={bookOrder}
        ref={pager}
        data={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={!selecting}
        initialScrollIndex={chapter - 1}
        getItemLayout={(_data, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        keyExtractor={(n) => String(n)}
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        onMomentumScrollEnd={onPageEnd}
        // 자리를 못 재고 들어온 경우(드문 경쟁 상태) 한 박자 뒤에 다시 보낸다
        onScrollToIndexFailed={({ index }) => {
          setTimeout(() => pager.current?.scrollToIndex({ index, animated: false }), 0);
        }}
        renderItem={({ item }) =>
          item > book.chapterCount ? (
            // 밀고 있는 동안 보이는 쪽. 멎으면 onPageEnd가 다음 권을 편다
            <Pressable style={[styles.cross, { width }]} onPress={crossToNextBook}>
              <Text style={styles.crossKicker}>{t('reader.nextBook')}</Text>
              <Text style={styles.crossName}>{nextBook ? bookName(nextBook, locale) : ''}</Text>
              <Ionicons name="arrow-forward" size={20} color={c.accent} />
            </Pressable>
          ) : (
            <ChapterPage
              width={width}
              userId={userId}
              version={version}
              cycle={cycle}
              bookOrder={bookOrder}
              chapter={item}
              verseCount={book.verses[item - 1] ?? 0}
              fontSize={fontSize}
              active={item === chapter}
              hasNext={item < book.chapterCount || nextBook !== null}
              nextLabel={
                item < book.chapterCount ? ch(item + 1) : nextBook ? bookName(nextBook, locale) : ''
              }
              premiumReady={premiumReady}
              canNotes={canNotes}
              onNeedPremium={needPremium}
              onOpenNote={openNote}
              onPickRange={setColoring}
              onSelectingChange={setSelecting}
              onReadChanged={handleReadChanged}
              onCounts={handleCounts}
              onBumpNext={() => goToChapter(item + 1)}
              refreshKey={refreshKey}
              jumpToVerse={item === chapter ? (jump?.verse ?? null) : null}
              jumpToken={jump?.token ?? 0}
            />
          )
        }
      />

      <View style={styles.footer}>
        <Pressable style={styles.nav} disabled={!hasPrev} onPress={() => goToChapter(chapter - 1)}>
          <Text style={[styles.navText, !hasPrev && styles.navDisabled]}>‹ {prevLabel}</Text>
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
              color={chapterDone ? c.surface : c.textBody}
            />
            <Text style={[styles.doneText, chapterDone && styles.doneTextOn]}>
              {t('reader.markChapter')}
            </Text>
          </View>
          <Text style={[styles.count, chapterDone && styles.countOn]}>
            {t('reader.versesRead', { read: readCount, total: shownCount })}
          </Text>
        </Pressable>
        <Pressable style={styles.nav} disabled={!hasNext} onPress={() => goToChapter(chapter + 1)}>
          <Text style={[styles.navText, !hasNext && styles.navDisabled]}>{nextLabel} ›</Text>
        </Pressable>
      </View>

      <ChapterNoteSheet
        visible={noteAt !== null}
        title={noteTitle}
        note={noteAt === null ? null : (notes[noteAt] ?? null)}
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
                <Ionicons name="chevron-back" size={24} color={c.textSoft} />
              </Pressable>
            ) : (
              <View style={{ width: 24 }} />
            )}
            <Text style={styles.pickerTitle}>
              {pickerBook && pickerBookObj
                ? `${bookName(pickerBookObj, locale)} · ${t('reader.chapterSelect')}`
                : t('reader.bookSelect')}
            </Text>
            <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
              <Ionicons name="close" size={24} color={c.textSoft} />
            </Pressable>
          </View>

          {pickerBook == null ? (
            <>
              {/* 66권을 쓸어내리지 않아도 되게. 한글·영문·약어 어느 쪽으로 쳐도 걸린다 */}
              <TextInput
                style={styles.filter}
                value={bookQuery}
                onChangeText={setBookQuery}
                placeholder={t('reader.bookFilter')}
                placeholderTextColor={c.faint}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
                accessibilityLabel={t('reader.bookFilter')}
              />
              <ScrollView
                contentContainerStyle={{ paddingVertical: 8 }}
                keyboardShouldPersistTaps="handled"
              >
                {filtered.length === 0 ? (
                  <Text style={styles.empty}>{t('reader.noBook')}</Text>
                ) : (
                  filtered.map((b) => (
                    <Pressable
                      key={b.order}
                      style={styles.bookRow}
                      onPress={() => setPickerBook(b.order)}
                    >
                      <Text style={styles.bookName}>{bookName(b, locale)}</Text>
                      <Text style={styles.bookMeta}>{ch(b.chapterCount)}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            </>
          ) : (
            <ScrollView contentContainerStyle={styles.chGrid}>
              {Array.from({ length: pickerBookObj?.chapterCount ?? 0 }, (_v, i) => i + 1).map(
                (n) => (
                  <Pressable key={n} style={styles.chCell} onPress={() => pickChapter(n)}>
                    <Text style={styles.chText}>{n}</Text>
                  </Pressable>
                ),
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      {/*
        절 고르기. 책·장은 제목에서 고르고 절은 여기서 고른다 - 세 단계를 한 창에 쌓으면
        늘 쓰는 "책 바꾸기"까지 한 단계씩 길어진다.
        보이는 절 수로 센다(역본에 따라 기준 절 수보다 많을 수 있다).
      */}
      <Modal visible={verseOpen} animationType="slide" onRequestClose={() => setVerseOpen(false)}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.pickerHead}>
            <View style={{ width: 24 }} />
            <Text style={styles.pickerTitle}>
              {bookName(book, locale)} {ch(chapter)} · {t('reader.verseSelect')}
            </Text>
            <Pressable onPress={() => setVerseOpen(false)} hitSlop={10}>
              <Ionicons name="close" size={24} color={c.textSoft} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.chGrid}>
            {Array.from({ length: shownCount }, (_v, i) => i + 1).map((n) => (
              <Pressable key={n} style={styles.chCell} onPress={() => pickVerse(n)}>
                <Text style={styles.chText}>{n}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 4,
    },
    titleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    title: { fontSize: 18, fontWeight: '700', color: c.text },
    headActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    aa: { fontSize: 17, fontWeight: '700', color: c.muted },
    subRow: {
      paddingHorizontal: 20,
      paddingTop: 6,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    subtitle: { fontSize: 12, color: c.faint },
    transToggle: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 14,
      marginTop: 8,
    },
    transPaid: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    transText: { fontSize: 13, color: c.faint, fontWeight: '600' },
    transOn: { color: c.accent },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 24,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    nav: { minWidth: 60 },
    navText: { fontSize: 14, color: c.textSoft, fontWeight: '600' },
    navDisabled: { color: c.borderStrong },
    count: { fontSize: 11, color: c.muted },
    countOn: { color: c.border },
    // 읽는 내내 눈에 있어야 하지만 본문을 이기면 안 된다 - 평소엔 종이색 알약, 누르면 채운다
    done: {
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: c.surfaceAlt,
    },
    doneOn: { backgroundColor: c.text },
    doneTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    doneText: { fontSize: 13, color: c.textBody, fontWeight: '700' },
    doneTextOn: { color: c.onAccent },
    filter: {
      marginHorizontal: 16,
      marginTop: 4,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      fontSize: 15,
      color: c.text,
    },
    empty: {
      textAlign: 'center',
      paddingVertical: 28,
      fontSize: 14,
      color: c.muted,
    },
    cross: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
    crossKicker: {
      fontSize: 12,
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
    },
    crossName: { fontSize: 22, fontWeight: '700', color: c.text },
    missing: { padding: 24, fontSize: 16, color: c.muted },
    pickerHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    pickerTitle: { fontSize: 17, fontWeight: '700', color: c.text },
    bookRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: c.bg,
    },
    bookName: { fontSize: 16, color: c.textSoft },
    bookMeta: { fontSize: 13, color: c.faint },
    chGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 10 },
    chCell: {
      width: 52,
      height: 52,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chText: { fontSize: 16, fontWeight: '600', color: c.textSoft },
  });
