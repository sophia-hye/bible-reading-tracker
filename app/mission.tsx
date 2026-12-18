import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { defaultMissionTarget, MISSION_LADDER } from '../src/domain/cycle';
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function MissionScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const { completed, settings, setMission } = useReadingStore();
  // 목표는 역본을 합친 완독 횟수를 따른다 — 역본별 회차(cycle)를 넣으면
  // 역본을 바꾼 사람에게 이미 지난 목표가 추천된다.
  // 자동 추천은 지금 하고 있는 회독 **다음** 칸이다(2독 완료·3독 중 → 5독):
  // 아래 선택지(v > completed)에는 3독도 있지만, 추천은 진행 중인 칸을 건너뛴다.
  const auto = defaultMissionTarget(completed + 1);
  const current = settings.missionTarget;

  const options = MISSION_LADDER.filter((v) => v > completed);

  const choose = async (target: number | null) => {
    await setMission(target);
    router.back();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="close" size={26} color={c.textSoft} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('mission.title')}</Text>
        <Text style={styles.sub}>{t('mission.sub')}</Text>

        <Pressable
          style={[styles.row, current === null && styles.rowOn]}
          onPress={() => choose(null)}
        >
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t('mission.auto')}</Text>
            <Text style={styles.rowSub}>
              {auto != null ? t('mission.autoNow', { n: auto }) : t('mission.autoDone')}
            </Text>
          </View>
          {current === null && <Ionicons name="checkmark-circle" size={22} color={c.accent} />}
        </Pressable>

        {options.map((v) => (
          <Pressable
            key={v}
            style={[styles.row, current === v && styles.rowOn]}
            onPress={() => choose(v)}
          >
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{t('mission.round', { n: v })}</Text>
              <Text style={styles.rowSub}>{t('mission.roundSub', { n: v })}</Text>
            </View>
            {current === v && <Ionicons name="checkmark-circle" size={22} color={c.accent} />}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: { paddingHorizontal: 16, paddingTop: 4 },
    content: { padding: 24, paddingTop: 8 },
    title: { fontSize: 28, fontWeight: '700', color: c.text },
    sub: { fontSize: 14, color: c.muted, marginTop: 6, marginBottom: 20 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: c.border,
      padding: 16,
      marginBottom: 10,
    },
    rowOn: { borderColor: c.text },
    rowText: { flex: 1 },
    rowTitle: { fontSize: 16, fontWeight: '600', color: c.text },
    rowSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  });
