import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarBody } from '../../components/records/CalendarBody';
import { GridBody } from '../../components/records/GridBody';
import { useT } from '../../lib/i18n';
import { useStyles, useColors, type Colors } from '../../lib/theme';

type RecordView = 'calendar' | 'grid';

/**
 * 돌아보는 것들 — 통계, 미션, 배지, 연말 리포트, 공유.
 *
 * 전에는 모두 '더보기' 서랍에 있었다. 서랍에는 계정과 설정도 함께 있어서, 배지를
 * 찾던 사람이 테마 설정을 지나쳐야 했다. 이것들이 답하는 질문은 하나다 - 내가
 * 얼마나 읽었나. 그건 이 탭의 질문이기도 하다.
 */
/**
 * 돌아보는 자리들. 전부 "이미 읽은 것"을 보여 주는 화면이다.
 *
 * 회독 목표(/mission)는 여기 두지 않는다 - 그건 돌아보는 것이 아니라 정해 두는 것이고,
 * 통독 목표(/goal)와 짝이라 설정에 함께 있어야 한다. 둘을 갈라 놓으면 목표 하나를
 * 고치러 들어온 사람이 나머지 하나를 못 찾는다.
 */
const LOOK_BACK = [
  { icon: 'stats-chart-outline', label: 'more.stats', href: '/stats' },
  { icon: 'star-outline', label: 'more.badges', href: '/badges' },
  { icon: 'sparkles-outline', label: 'more.yearReport', href: '/year-report' },
  { icon: 'share-outline', label: 'more.share', href: '/share' },
] as const;

/**
 * 기록 — "내가 얼마나 읽었나"에 답하는 한 자리.
 *
 * 달력과 66권 격자를 한 탭으로 합쳤다. 둘은 같은 질문에 답한다 — 하나는 날짜로,
 * 하나는 책으로. 따로 둘 때는 탭 다섯 칸 가운데 둘을 쓰면서도 "읽기"로 가는 길이
 * 홈의 단추 하나뿐이었다. 비운 칸은 성경 탭이 받는다(app/(tabs)/bible.tsx).
 *
 * 홈은 "오늘 뭘 읽지", 성경은 "지금 읽자", 여기는 "얼마나 읽었나"다.
 */
export default function RecordsScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const [view, setView] = useState<RecordView>('calendar');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.head}>
        <Text style={styles.h1}>{t('tab.records')}</Text>
        <View style={styles.segment}>
          {(['calendar', 'grid'] as const).map((key) => (
            <Pressable
              key={key}
              style={[styles.segmentBtn, view === key && styles.segmentBtnOn]}
              onPress={() => setView(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === key }}
            >
              <Text style={[styles.segmentText, view === key && styles.segmentTextOn]}>
                {t(key === 'calendar' ? 'records.viewCalendar' : 'records.viewGrid')}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {LOOK_BACK.map((item) => (
          <Pressable
            key={item.href}
            style={styles.chip}
            onPress={() => router.push(item.href)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t(item.label)}
          >
            <Ionicons name={item.icon} size={13} color={c.muted} style={styles.chipIcon} />
            <Text style={styles.chipText}>{t(item.label)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {view === 'calendar' ? <CalendarBody /> : <GridBody />}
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
    segment: {
      flexDirection: 'row',
      backgroundColor: c.surfaceAlt,
      borderRadius: 10,
      padding: 3,
    },
    segmentBtn: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8 },
    segmentBtnOn: { backgroundColor: c.surface },
    segmentText: { fontSize: 13, fontWeight: '600', color: c.muted },
    segmentTextOn: { color: c.text },
    chips: { paddingHorizontal: 20, paddingBottom: 10, gap: 6 },
    // 글자와 아이콘의 lineHeight를 15로 못 박아 두었기에(아래) 여백이 곧 높이다:
    // 15 + 10 + 10 = 35. 박기 전에는 여백을 줄여도 높이가 꿈쩍하지 않았다 - Ionicons도
    // 글자 상자여서 제 글꼴 줄높이를 들고 오는데, alignItems: 'center'인 줄의 높이는
    // **가장 높은 자식**을 따르기 때문이다. 그래서 둘 다 조여야 여백이 말을 듣는다.
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 10,
      paddingHorizontal: 13,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    // 아이콘 상자도 조인다 - 이걸 빼면 여백을 아무리 정해도 칩 높이가 따라오지 않는다
    chipIcon: { lineHeight: 15 },
    chipText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: c.muted },
  });
