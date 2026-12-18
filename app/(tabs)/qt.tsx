import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDriver } from '../../lib/db/database';
import { useLocale, useT } from '../../lib/i18n';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../../lib/theme';
import { listQtEntries, type QtEntry } from '../../src/db/qtRepo';
import { formatDay } from '../../src/domain/clockText';
import { qtHeading } from '../../src/domain/qt';

/** 목록 한 줄에 보여 줄 머리글 길이 */
const HEADING_MAX = 40;

/**
 * 머리글 아래 두 줄. 적힌 칸 가운데 앞선 것을 보여 주되,
 * 머리글이 이미 그 글이면 같은 말을 두 번 쓰지 않는다.
 *
 * 묵상만 보지 않는 이유: 제목과 기도만 적은 날에도 목록이 비어 보이면 안 된다.
 */
function qtExcerpt(entry: QtEntry, heading: string): string {
  for (const text of [entry.body, entry.summary, entry.question, entry.application, entry.prayer]) {
    const flat = text.replace(/\s+/g, ' ').trim();
    if (flat !== '' && !heading.startsWith(flat.slice(0, 12))) return flat;
  }
  return '';
}

/**
 * QT — 날마다 쓰는 묵상 한 편 (FR-30).
 *
 * 혼자 쓰는 것이 먼저다. 그룹이 없어도 쓰고, 나누고 싶을 때만 나눈다. 전에는 커뮤니티
 * 탭 안쪽에만 길이 있어서 그룹에 들어가야만 쓸 수 있었다 — 혼자 성경 읽듯 쓰고 싶은
 * 사람이 못 쓰는 자리였다 (계획 2.56).
 *
 * 장별 메모(FR-22)와는 다른 것이다. 메모는 읽으면서 장이나 절에 붙이는 짧은 기록이고
 * 여기는 날짜 단위의 글 한 편이다. 왜 하루 한 편인지는 src/domain/qt.ts에 적어 두었다.
 */
export default function QtScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const [entries, setEntries] = useState<QtEntry[]>([]);

  // 쓰고 돌아왔을 때 목록이 그대로면 방금 쓴 글이 없는 것으로 보인다 — 올 때마다 다시 읽는다
  useFocusEffect(
    useCallback(() => {
      setEntries(listQtEntries(getDriver(), userId));
    }, [userId]),
  );

  const today = new Date().toISOString().slice(0, 10);
  const wroteToday = entries.some((e) => e.qtOn === today);

  const open = (qtOn: string) => router.push(`/qt/${qtOn}`);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.head}>
        <Text style={styles.h1}>{t('qt.title')}</Text>
        <Pressable
          style={styles.write}
          onPress={() => open(today)}
          accessibilityRole="button"
          accessibilityLabel={t(wroteToday ? 'qt.editToday' : 'qt.writeToday')}
        >
          <Ionicons name={wroteToday ? 'create-outline' : 'add'} size={17} color={c.onAccent} />
          <Text style={styles.writeText}>{t(wroteToday ? 'qt.editToday' : 'qt.writeToday')}</Text>
        </Pressable>
      </View>

      {/* 로그인하지 않으면 이 기기에만 남는다 — 폰을 바꾸고 나서 알게 되면 늦다 */}
      {userId === GUEST && <Text style={styles.localOnly}>{t('qt.localOnly')}</Text>}

      {entries.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="leaf-outline" size={44} color={c.dim} />
          <Text style={styles.emptyH}>{t('qt.empty')}</Text>
          <Text style={styles.emptyBody}>{t('qt.emptyBody')}</Text>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(item) => item.qtOn}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const heading = qtHeading(item, HEADING_MAX);
            const excerpt = qtExcerpt(item, heading);
            return (
              <Pressable style={styles.row} onPress={() => open(item.qtOn)}>
                <View style={styles.rowTop}>
                  <Text style={styles.day}>
                    {item.qtOn === today
                      ? t('qt.today')
                      : formatDay(new Date(`${item.qtOn}T12:00:00Z`), locale)}
                  </Text>
                  {item.sharedGroupId !== '' && (
                    <Text style={styles.sharedTag}>{t('qt.sharedTag')}</Text>
                  )}
                </View>
                <Text style={styles.heading} numberOfLines={1}>
                  {heading === '' ? t('qt.untitled') : heading}
                </Text>
                {excerpt !== '' && (
                  <Text style={styles.excerpt} numberOfLines={2}>
                    {excerpt}
                  </Text>
                )}
              </Pressable>
            );
          }}
        />
      )}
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
      paddingBottom: 8,
      gap: 10,
    },
    h1: { fontSize: 24, fontWeight: '700', color: c.text },
    write: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 8,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: c.accent,
    },
    writeText: { fontSize: 13, fontWeight: '700', color: c.onAccent },
    localOnly: { paddingHorizontal: 20, paddingBottom: 8, fontSize: 12, color: c.faint },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 40,
      gap: 8,
    },
    emptyH: { fontSize: 19, fontWeight: '700', color: c.text, marginTop: 6 },
    emptyBody: { fontSize: 14, color: c.muted, textAlign: 'center', lineHeight: 21 },
    list: { paddingHorizontal: 20, paddingBottom: 40, gap: 10 },
    row: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 14,
      gap: 4,
    },
    rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    day: { fontSize: 12, fontWeight: '600', color: c.muted },
    sharedTag: { fontSize: 11, fontWeight: '700', color: c.accent },
    heading: { fontSize: 16, fontWeight: '700', color: c.text },
    excerpt: { fontSize: 13, color: c.textBody, lineHeight: 20 },
  });
