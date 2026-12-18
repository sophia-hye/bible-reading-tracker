import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDriver } from '../../lib/db/database';
import { useLocale, useT } from '../../lib/i18n';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../../lib/theme';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { listQtEntries, type QtEntry } from '../../src/db/qtRepo';
import { formatDay, formatMonth } from '../../src/domain/clockText';
import { qtHeading } from '../../src/domain/qt';
import { filterQt, groupQtByMonth } from '../../src/domain/qtList';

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
  const premium = usePremiumStore((s) => s.entitlement.premium);
  const [entries, setEntries] = useState<QtEntry[]>([]);
  const [query, setQuery] = useState('');

  // 달로 묶어 보여 준다. 날마다 쓰면 한 해에 365편이 쌓이는데, 구분 없이 흘러내리면
  // 어느 철의 글인지 알 수가 없다. 찾기는 글자로 따로 낸다 (src/domain/qtList.ts)
  const sections = useMemo(() => groupQtByMonth(filterQt(entries, query)), [entries, query]);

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
        {/*
          돌아보기는 쌓인 글을 다루는 자리다 - 지난 해 오늘, 그리고 내보내기.
          10편일 때는 쓸 일이 없고 300편이 되면 꼭 필요해지는 기능이라 프리미엄으로 둔다.
          잠겼으면 감추지 않고 자물쇠를 보여 준다 (그룹 만들기와 같은 결).
        */}
        <Pressable
          style={styles.lookBack}
          onPress={() =>
            premium
              ? router.push('/qt-lookback')
              : router.push({ pathname: '/premium', params: { reason: 'qtLookBack' } })
          }
          accessibilityRole="button"
          accessibilityLabel={t('qt.lookBack')}
        >
          <Ionicons name="time-outline" size={19} color={c.muted} />
          {!premium && <Ionicons name="lock-closed" size={11} color={c.accent} />}
        </Pressable>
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

      {/*
        검색은 글이 쌓인 뒤에야 쓸모가 있다 - 한 편도 없을 때 빈 검색창부터 보여 주면
        써야 할 것이 있는 자리에 찾을 것부터 묻는 꼴이 된다
      */}
      {entries.length > 0 && (
        <View style={styles.searchBox}>
          <Ionicons name="search" size={15} color={c.dim} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={t('qt.searchPlaceholder')}
            placeholderTextColor={c.dim}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel={t('qt.searchPlaceholder')}
          />
          {query !== '' && (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('qt.searchClear')}
            >
              <Ionicons name="close-circle" size={16} color={c.dim} />
            </Pressable>
          )}
        </View>
      )}

      {entries.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="leaf-outline" size={44} color={c.dim} />
          <Text style={styles.emptyH}>{t('qt.empty')}</Text>
          <Text style={styles.emptyBody}>{t('qt.emptyBody')}</Text>
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="search-outline" size={40} color={c.dim} />
          <Text style={styles.emptyH}>{t('qt.searchEmpty')}</Text>
          <Text style={styles.emptyBody}>{t('qt.searchEmptyBody', { q: query.trim() })}</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.qtOn}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled
          keyboardShouldPersistTaps="handled"
          renderSectionHeader={({ section }) => (
            <View style={styles.monthHead}>
              <Text style={styles.monthText}>{formatMonth(section.month, locale)}</Text>
              <Text style={styles.monthCount}>
                {t('qt.monthCount', { n: section.data.length })}
              </Text>
            </View>
          )}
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
    lookBack: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginHorizontal: 20,
      marginBottom: 8,
      paddingHorizontal: 12,
      height: 38,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    // 높이는 상자가 들고 있다 - 글꼴마다 다른 기본 높이에 줄이 끌려가지 않도록
    searchInput: { flex: 1, fontSize: 14, color: c.text, padding: 0 },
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
    // gap을 쓰지 않는다 - SectionList에서는 머리글에도 같은 간격이 붙어
    // 달 이름이 글 줄에서 떨어져 보인다. 간격은 줄과 머리글이 따로 들고 있다
    list: { paddingHorizontal: 20, paddingBottom: 40 },
    monthHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingTop: 14,
      paddingBottom: 6,
      backgroundColor: c.bg,
    },
    monthText: { fontSize: 13, fontWeight: '700', color: c.muted },
    monthCount: { fontSize: 12, color: c.dim },
    row: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      padding: 14,
      marginBottom: 10,
      gap: 4,
    },
    rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    day: { fontSize: 12, fontWeight: '600', color: c.muted },
    sharedTag: { fontSize: 11, fontWeight: '700', color: c.accent },
    heading: { fontSize: 16, fontWeight: '700', color: c.text },
    excerpt: { fontSize: 13, color: c.textBody, lineHeight: 20 },
  });
