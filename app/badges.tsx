import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { BADGES, BADGE_GROUPS, BADGE_GROUP_TITLES, badgeText } from '../src/domain/achievements';
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function BadgesScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const earned = useReadingStore((s) => s.badges);

  // 백 개를 한 격자에 쏟으면 무엇을 향해 가는지 알 수 없다. 계열로 묶으면
  // "읽은 날"은 모았고 "회독"은 이제 시작이라는 것이 한눈에 보인다
  const sections = useMemo(
    () =>
      BADGE_GROUPS.map((group) => {
        const badges = BADGES.filter((b) => b.group === group);
        return {
          group,
          title: badgeText(BADGE_GROUP_TITLES[group], locale),
          badges,
          earned: badges.filter((b) => earned.has(b.key)).length,
        };
      }),
    [earned, locale],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('badges.title')}</Text>
        <View style={{ width: 26 }} />
      </View>
      <Text style={styles.count}>
        {t('badges.count', { n: earned.size, total: BADGES.length })}
      </Text>

      <ScrollView contentContainerStyle={styles.content}>
        {sections.map((section) => (
          <View key={section.group} style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionCount}>
                {t('badges.groupCount', {
                  n: section.earned,
                  total: section.badges.length,
                })}
              </Text>
            </View>
            <View style={styles.grid}>
              {section.badges.map((b) => {
                const has = earned.has(b.key);
                return (
                  <View key={b.key} style={styles.cell}>
                    <View style={[styles.badge, has ? styles.badgeOn : styles.badgeOff]}>
                      <Ionicons
                        name={has ? 'star' : 'star-outline'}
                        size={24}
                        color={has ? c.onDark : c.borderStrong}
                      />
                    </View>
                    <Text style={[styles.name, !has && styles.locked]}>
                      {badgeText(b.name, locale)}
                    </Text>
                    <Text style={styles.desc}>{badgeText(b.desc, locale)}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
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
    count: {
      textAlign: 'center',
      fontSize: 13,
      color: c.muted,
      marginTop: 2,
      marginBottom: 8,
    },
    content: { padding: 16, paddingBottom: 40 },
    section: { marginBottom: 20 },
    sectionHead: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
    },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: c.textSoft },
    sectionCount: { fontSize: 12, color: c.muted },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: {
      width: '33.33%',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 4,
    },
    badge: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    badgeOn: { backgroundColor: c.darkCard },
    badgeOff: { backgroundColor: c.surfaceAlt },
    name: {
      fontSize: 13,
      fontWeight: '600',
      color: c.textSoft,
      textAlign: 'center',
    },
    locked: { color: c.faint },
    desc: { fontSize: 11, color: c.faint, textAlign: 'center', marginTop: 2 },
  });
