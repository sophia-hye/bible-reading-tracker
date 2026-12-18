import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { labelFor } from '../lib/bibleText';
import { SEARCH_LIMIT, searchBible } from '../lib/bibleSearch';
import { bookName, useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import {
  isSearchable,
  makeSnippet,
  normalizeQuery,
  type VerseHit,
} from '../src/domain/verseSearch';
import { useStyles, useColors, type Colors } from '../lib/theme';

/** 글자를 칠 때마다 성경을 훑지 않도록 손이 멎기를 기다리는 시간 */
const DEBOUNCE_MS = 320;

const ALL_ORDERS = BIBLE_BOOKS.map((b) => b.order);

export default function SearchScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  // 읽고 있는 역본에서 찾는다 - 화면에 보이는 글과 찾은 글이 달라서는 안 된다
  const version = useReadingStore((s) => s.version);

  const [query, setQuery] = useState('');
  const [needle, setNeedle] = useState('');
  const [hits, setHits] = useState<VerseHit[]>([]);
  const [booksDone, setBooksDone] = useState(0);
  const [running, setRunning] = useState(false);

  /** 지금 돌고 있는 찾기의 표. 새 찾기가 시작되면 앞의 것은 이 값을 보고 스스로 멈춘다 */
  const runId = useRef(0);

  // 손이 멎은 뒤에 찾는다
  useEffect(() => {
    const timer = setTimeout(() => setNeedle(normalizeQuery(query)), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    runId.current += 1;
    const mine = runId.current;
    setHits([]);
    setBooksDone(0);

    if (!isSearchable(needle)) {
      setRunning(false);
      return;
    }

    setRunning(true);
    void searchBible(version, needle, ALL_ORDERS, SEARCH_LIMIT, {
      onBook: (found, done) => {
        if (runId.current !== mine) return;
        setBooksDone(done);
        if (found.length > 0) setHits((prev) => [...prev, ...found]);
      },
      cancelled: () => runId.current !== mine,
    })
      .catch((error: unknown) => {
        console.error('본문 찾기에 실패했습니다', error);
      })
      .finally(() => {
        if (runId.current === mine) setRunning(false);
      });

    // 화면을 떠나거나 말이 바뀌면 돌던 찾기를 버린다
    return () => {
      runId.current += 1;
    };
  }, [needle, version]);

  const open = useCallback(
    (hit: VerseHit) => {
      router.push({
        pathname: '/reader/[order]/[chapter]',
        params: {
          order: String(hit.bookOrder),
          chapter: String(hit.chapter),
          verse: String(hit.verse),
        },
      });
    },
    [router],
  );

  const byOrder = useMemo(() => new Map(BIBLE_BOOKS.map((b) => [b.order, b])), []);

  const status = () => {
    if (!isSearchable(needle)) return t('search.min');
    if (running) return t('search.searching', { done: booksDone });
    if (hits.length === 0) return t('search.none');
    if (hits.length >= SEARCH_LIMIT) return t('search.capped', { n: SEARCH_LIMIT });
    return t('search.count', { n: hits.length });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('search.title')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder={t('search.placeholder')}
        placeholderTextColor={c.faint}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={t('search.placeholder')}
      />
      <Text style={styles.basis}>{t('search.basis', { version: labelFor(version) })}</Text>

      <View style={styles.statusRow}>
        {running && <ActivityIndicator size="small" color={c.muted} />}
        <Text style={styles.status}>{status()}</Text>
      </View>

      <FlatList
        data={hits}
        keyExtractor={(h) => `${h.bookOrder}-${h.chapter}-${h.verse}`}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const book = byOrder.get(item.bookOrder);
          return (
            <Pressable style={styles.hit} onPress={() => open(item)} accessibilityRole="link">
              <Text style={styles.where}>
                {book ? bookName(book, locale) : item.bookOrder} {item.chapter}:{item.verse}
              </Text>
              <Text style={styles.text}>{makeSnippet(item.text, needle)}</Text>
            </Pressable>
          );
        }}
      />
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
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    input: {
      marginHorizontal: 20,
      marginTop: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      fontSize: 16,
      color: c.text,
    },
    basis: { marginHorizontal: 20, marginTop: 6, fontSize: 12, color: c.faint },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 20,
      paddingTop: 10,
    },
    status: { fontSize: 13, color: c.muted },
    list: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
    hit: {
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    where: {
      fontSize: 13,
      fontWeight: '700',
      color: c.accent,
      marginBottom: 4,
    },
    text: { fontSize: 15, lineHeight: 23, color: c.textSoft },
  });
