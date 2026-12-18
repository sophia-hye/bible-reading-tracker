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
        style={styles.chipScroll}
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
    // 아래 여백을 두지 않는다. 달력도 66권도 제 본문에 padding 20을 들고 있어서,
    // 여기에 10을 더 두면 칩 줄 아래만 30이 되어 위(머리의 paddingBottom 8)와 어긋난다.
    // 0으로 두면 칩과 본문 사이가 20 - 좌우 여백과 같은 값이라 눈에 맞는다.
    // 줄 자체의 높이도 못 박는다 - 가로 ScrollView는 제 칸에서 남는 세로 공간을
    // 들고 있을 수 있어서, 칩만 낮춰도 줄 아래가 넓어 보인다
    chipScroll: { flexGrow: 0, height: 35 },
    chips: { paddingHorizontal: 20, gap: 6 },
    // 높이는 height로 정한다. 세로 여백(paddingVertical)으로는 움직이지 않았다 -
    // 가로 ScrollView 안의 자식은 세로로 늘어나(stretch) 제 여백보다 줄의 높이를 따른다.
    // height를 박으면 그 줄의 높이 자체가 정해지므로 말을 듣는다.
    //
    // 35 = 글자 15 + 테두리 1+1 + 위아래 9+9. 글자와 아이콘의 lineHeight를 15로
    // 맞춰 두었기에(아래) 이 셈이 맞는다. 맞추기 전에는 Ionicons가 제 글꼴 줄높이를
    // 들고 와서 칩이 그만큼 두꺼웠다.
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 35,
      paddingHorizontal: 11,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    // 아이콘 상자도 조인다 - 이걸 빼면 글자보다 높아져서 칩 속이 아래로 쏠린다
    chipIcon: { lineHeight: 15 },
    chipText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: c.muted },
  });
