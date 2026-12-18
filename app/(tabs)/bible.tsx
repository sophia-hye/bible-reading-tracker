import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { labelFor } from '../../lib/bibleText';
import { bookName, useLocale, useT } from '../../lib/i18n';
import { useReadingStore } from '../../lib/store/readingStore';
import { BIBLE_BOOKS } from '../../src/data/bibleData';
import { filterBooks } from '../../src/domain/bookSearch';
import { useStyles, useColors, type Colors } from '../../lib/theme';

/**
 * 성경 — 아무 데나 찾아 읽는 자리.
 *
 * 홈의 '읽기'는 오늘 분량으로 데려가지만, 설교를 들으며 "요한복음 3장 16절"을 펴려면
 * 홈 > 읽기 > 제목 > 66권 중 고르기 > 장 고르기를 거쳐야 했다. 예배 중에 쓸 수 없는
 * 길이다. 그래서 탭으로 올렸다.
 *
 * 홈의 단추는 그대로 둔다. 둘은 다른 일을 한다 — 하나는 오늘 읽을 곳으로, 여기는
 * 찾고 싶은 곳으로 간다.
 */
export default function BibleScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const version = useReadingStore((s) => s.version);

  const [query, setQuery] = useState('');
  const books = useMemo(() => filterBooks(BIBLE_BOOKS, query), [query]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.head}>
        <Text style={styles.h1}>{t('tab.bible')}</Text>
        {/* 읽으면서 쓰는 것들은 읽는 자리에 둔다 - 전에는 '더보기' 서랍에 있었다 */}
        <View style={styles.headActions}>
          <Pressable
            onPress={() => router.push('/notes')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('more.notes')}
          >
            <Ionicons name="document-text-outline" size={23} color={c.muted} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/search')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('search.title')}
          >
            <Ionicons name="search-outline" size={24} color={c.muted} />
          </Pressable>
        </View>
      </View>
      <Text style={styles.sub}>{labelFor(version)}</Text>

      <TextInput
        style={styles.filter}
        value={query}
        onChangeText={setQuery}
        placeholder={t('reader.bookFilter')}
        placeholderTextColor={c.faint}
        autoCorrect={false}
        clearButtonMode="while-editing"
        accessibilityLabel={t('reader.bookFilter')}
      />

      <FlatList
        data={books}
        keyExtractor={(book) => String(book.order)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t('reader.noBook')}</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => router.push(`/book/${item.order}`)}
            accessibilityRole="button"
          >
            <Text style={styles.name}>{bookName(item, locale)}</Text>
            <Text style={styles.count}>{t('bible.chapters', { n: item.chapterCount })}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 8,
    },
    headActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    h1: { fontSize: 24, fontWeight: '700', color: c.text },
    sub: { paddingHorizontal: 20, marginTop: 2, fontSize: 13, color: c.muted },
    filter: {
      marginHorizontal: 20,
      marginTop: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      fontSize: 15,
      color: c.text,
    },
    list: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
    empty: { marginTop: 30, textAlign: 'center', fontSize: 14, color: c.muted },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    name: { flex: 1, fontSize: 16, color: c.text },
    count: { fontSize: 12, color: c.faint },
  });
