import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PremiumGate } from '../components/PremiumGate';
import { bookName, useLocale, useT } from '../lib/i18n';
import { getDriver } from '../lib/db/database';
import { usePremiumStore } from '../lib/store/premiumStore';
import { useReadingStore } from '../lib/store/readingStore';
import { BIBLE_BOOKS } from '../src/data/bibleData';
import { listChapterNotes } from '../src/db/noteRepo';
import { noteExcerpt } from '../src/domain/note';

/** 목록에 보여 줄 미리보기 길이 — 한 줄에 들어가는 만큼 */
const EXCERPT = 80;

/**
 * 적어 둔 메모 목록 (FR-22).
 *
 * 메모를 적을 수만 있고 다시 찾을 수 없으면 쓸모가 없다 — 장을 하나하나 넘겨 가며
 * 찾게 만들지 않는다. 누르면 그 장의 본문으로 간다.
 */
export default function NotesScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const premiumReady = usePremiumStore((s) => s.ready);
  const canNotes = usePremiumStore((s) => s.can('notes'));

  const notes = useMemo(() => listChapterNotes(getDriver(), userId), [userId]);

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
        <Ionicons name="chevron-back" size={26} color="#222" />
      </Pressable>
      <Text style={styles.headTitle}>{t('notes.title')}</Text>
      <View style={{ width: 26 }} />
    </View>
  );

  if (!premiumReady || !canNotes) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        {header}
        {premiumReady ? (
          <PremiumGate reason="notes" onDismiss={() => router.back()} />
        ) : (
          <ActivityIndicator style={styles.wait} color="#B91C1C" />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        {notes.length === 0 ? (
          <Text style={styles.empty}>{t('notes.empty')}</Text>
        ) : (
          <>
            <Text style={styles.count}>{t('notes.count', { n: notes.length })}</Text>
            {notes.map((note) => {
              const book = BIBLE_BOOKS.find((b) => b.order === note.bookOrder);
              const ch = locale === 'en' ? `${note.chapter}` : `${note.chapter}장`;
              // 절 메모는 어느 절인지까지 적는다 — 장 메모와 나란히 놓이기 때문이다 (FR-65)
              const where = note.verse === 0 ? ch : locale === 'en' ? `${ch}:${note.verse}` : `${ch} ${note.verse}절`;
              return (
                <Pressable
                  key={`${note.bookOrder}-${note.chapter}-${note.verse}`}
                  style={styles.card}
                  onPress={() => router.push(`/reader/${note.bookOrder}/${note.chapter}`)}
                  accessibilityRole="button"
                >
                  <Text style={styles.where}>
                    {book === undefined ? `${note.bookOrder}` : bookName(book, locale)} {where}
                  </Text>
                  <Text style={styles.body}>{noteExcerpt(note.body, EXCERPT)}</Text>
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headTitle: { fontSize: 17, fontWeight: '700', color: '#111' },
  wait: { marginTop: 40 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  empty: { marginTop: 40, textAlign: 'center', fontSize: 14, color: '#8A8780', lineHeight: 21 },
  count: { fontSize: 12, color: '#A8A59E', marginBottom: 10 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E4DC',
    padding: 14,
    marginBottom: 10,
  },
  where: { fontSize: 13, fontWeight: '700', color: '#B91C1C' },
  body: { fontSize: 14, color: '#333', marginTop: 6, lineHeight: 21 },
});
