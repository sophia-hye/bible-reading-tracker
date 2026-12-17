import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookProgressBar } from '../../components/BookProgressBar';
import { ProgressRing } from '../../components/ProgressRing';
import { labelFor } from '../../lib/bibleText';
import { useLocale, useT } from '../../lib/i18n';
import { goalFromSettings } from '../../lib/settings';
import { usePremiumStore } from '../../lib/store/premiumStore';
import { useReadingStore } from '../../lib/store/readingStore';
import { clearReadingWidget, pushReadingWidget } from '../../lib/widget/readingWidget';
import { BIBLE_BOOKS, NT_TOTAL_CHAPTERS, OT_TOTAL_CHAPTERS } from '../../src/data/bibleData';
import { effectiveGoal, findGoalPreset, goalBooks, goalProgress } from '../../src/domain/goal';
import { readingSequence } from '../../src/domain/readingOrder';
import { recommendNext } from '../../src/domain/recommend';
import { progressSummary } from '../../src/domain/progress';
import { currentStreak, longestStreak } from '../../src/domain/streak';
import { weekDates } from '../../src/domain/week';
import { defaultMissionTarget } from '../../src/domain/cycle';
import { useStyles, useColors, type Colors } from '../../lib/theme';

const WEEKDAYS_KO = ['월', '화', '수', '목', '금', '토', '일'];
const WEEKDAYS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** 하루에 추천하는 장 수의 상한 — 목표가 빡빡해도 한 화면에 담기는 분량까지만 권한다 */
const MAX_DAILY_CHAPTERS = 10;

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}
function formatDate(locale: 'ko' | 'en'): string {
  const d = new Date();
  if (locale === 'en') {
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]}요일`;
}

export default function HomeScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { ready, cycle, completed, entries, isRead, readDates, settings, version } =
    useReadingStore();

  // 미션 목표는 역본을 합친 완독 횟수 기준이다(§3.4a) — 미션 화면과 같은 값을 보여야 한다
  const missionTarget = settings.missionTarget ?? defaultMissionTarget(completed + 1);
  const summary = progressSummary(entries, cycle);
  const today = utcToday();
  const canCustomGoal = usePremiumStore((s) => s.can('customGoal'));
  // 홈 위젯은 프리미엄이다(FR-25·49) — 판정이 끝나기 전에는 둘 중 어느 쪽도 밀어 넣지 않는다
  const premiumReady = usePremiumStore((s) => s.ready);
  const canWidget = usePremiumStore((s) => s.can('widget'));

  // 목표 범위 안에서만 추천하고, 남은 기간에 맞춘 하루 분량을 쓴다.
  // 목표 객체를 고정해 둔다 — 렌더마다 새로 만들면 아래 읽기 순서 memo가 매번 깨진다.
  // 맞춤 계획(직접 고른 권)은 프리미엄이라, 권한이 없으면 성경 완독으로 되돌려 적용한다 —
  // 저장된 값은 건드리지 않으므로 구독하면 짜 둔 계획이 그대로 돌아온다(FR-24·49).
  const goal = useMemo(
    () => effectiveGoal(goalFromSettings(settings), canCustomGoal),
    [
      settings.goalKind,
      settings.goalPreset,
      settings.goalBooks,
      settings.goalDays,
      settings.goalStartedOn,
      canCustomGoal,
    ],
  );
  const goalStats = goalProgress(goal, BIBLE_BOOKS, isRead, today);
  const dailyChapters = Math.min(MAX_DAILY_CHAPTERS, Math.max(1, goalStats.chaptersPerDay));
  // 목표가 범위를, 읽기 순서가 그 범위를 지나는 차례를 정한다 (FR-04/FR-04a)
  const sequence = useMemo(
    () =>
      readingSequence(
        BIBLE_BOOKS,
        goalBooks(goal, BIBLE_BOOKS),
        settings.order,
        settings.customOrder,
      ),
    // 홈은 스토어 전체를 구독한다 — 체크 하나마다 66권을 다시 세우지 않도록 목표·순서가 바뀔 때만 계산한다
    [goal, settings.order, settings.customOrder],
  );
  const rec = recommendNext(sequence, isRead, dailyChapters);

  const scopeLabel =
    goal.kind === 'preset'
      ? (() => {
          const preset = findGoalPreset(goal.preset);
          if (!preset) return t('home.goalWhole');
          return locale === 'en' ? preset.nameEn : preset.nameKo;
        })()
      : goal.kind === 'books' && goal.books.length > 0
        ? t('home.goalBooks', { n: goal.books.length })
        : t('home.goalWhole');
  const goalStatus = goalStats.done
    ? t('home.goalDone')
    : goalStats.overdue
      ? t('home.goalOverdue')
      : goalStats.behind > 0
        ? t('home.goalBehind', { n: goalStats.behind })
        : t('home.goalOnTrack');
  // 기간이 끝났거나 다 읽었으면 하루 분량은 뜻이 없다 — "하루 1189장 · 0일 남음"을 띄우지 않는다
  const goalMeta =
    goalStats.done || goalStats.overdue
      ? `${goalStats.readChapters} / ${goalStats.totalChapters}`
      : `${t('home.goalPace', { n: goalStats.chaptersPerDay })} · ${t('home.goalDaysLeft', { n: goalStats.daysLeft })}`;

  const streak = currentStreak(readDates, today);
  /*
    한 번 끊기면 이 숫자는 0으로 돌아간다. 그 자리에 "계속 이어가요"만 떠 있으면 쌓아 온
    것이 없는 셈이 되어, 끊긴 사람에게 가장 모진 말이 된다. 그래서 지금이 제 최고가
    아닐 때는 최장 기록을 대신 내민다 - 다시 넘어설 데가 있다는 뜻이다.
    (줄의 글 조각 수는 그대로 둔다 - 작은 화면에서 이 줄이 잘리기 쉽다)
  */
  const best = useMemo(() => longestStreak(readDates), [readDates]);
  const readSet = new Set(readDates);
  const week = weekDates(today);
  const weekdays = locale === 'en' ? WEEKDAYS_EN : WEEKDAYS_KO;

  const recLabel = rec
    ? locale === 'en'
      ? `${rec.bookNameEn} ${rec.startChapter}${rec.endChapter > rec.startChapter ? `–${rec.endChapter}` : ''}`
      : `${rec.bookNameKo} ${rec.startChapter}${rec.endChapter > rec.startChapter ? `–${rec.endChapter}` : ''}장`
    : null;

  // 홈 위젯은 이 화면이 이미 센 값을 그대로 보여 준다 (FR-25) — 위젯이 따로 세면
  // 같은 날 앱과 위젯의 숫자가 어긋나고, 사용자는 어느 쪽이 맞는지 알 수 없다.
  // 구독이 끝났으면 빈 상태로 되돌린다 — 결제가 끝난 뒤에도 진도가 남아 있으면 안 된다.
  useEffect(() => {
    if (!ready || !premiumReady) return;
    // 위젯 안에서는 번역표를 들출 수 없으므로 글자를 여기서 만들어 넘긴다
    const labels = {
      title: t('widget.title'),
      emptyLabel: t('widget.empty'),
      countLabel: (read: number, total: number) => t('widget.count', { read, total }),
      streakLabel: (n: number) => t('widget.streak', { n }),
    };
    if (!canWidget) {
      clearReadingWidget(labels);
      return;
    }
    pushReadingWidget(
      {
        readChapters: goalStats.readChapters,
        totalChapters: goalStats.totalChapters,
        streak,
        todayLabel: recLabel ?? '',
      },
      labels,
    );
  }, [
    ready,
    premiumReady,
    canWidget,
    goalStats.readChapters,
    goalStats.totalChapters,
    streak,
    recLabel,
    t,
  ]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.today}>{t('home.today')}</Text>
          <View style={styles.topRight}>
            <Text style={styles.date}>{formatDate(locale)}</Text>
            {/* 설정은 탭 한 칸을 쓰지 않는다 - 왜인지는 app/more.tsx에 적어 두었다 */}
            <Pressable
              onPress={() => router.push('/more')}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('more.title')}
            >
              <Ionicons name="settings-outline" size={21} color={c.muted} />
            </Pressable>
          </View>
        </View>

        <Pressable style={styles.ringWrap} onPress={() => router.push('/overview')}>
          <ProgressRing
            percent={ready ? goalStats.percent : 0}
            read={goalStats.readChapters}
            total={goalStats.totalChapters}
          />
          <Text style={styles.ringHint}>{t('home.viewAll')}</Text>
        </Pressable>
        {/* 링·구약/신약 바·목표 진도·오늘의 읽기는 모두 지금 고른 역본의 기록이다(설계 §3.4a).
            역본을 바꾸면 수치가 통째로 달라지므로, 표시가 없으면 "진도가 사라졌다"로 읽힌다. */}
        <Text style={styles.versionNote}>
          {t('home.versionNote', { version: labelFor(version) })}
        </Text>

        <View style={styles.bars}>
          <View style={styles.barCol}>
            <View style={styles.barHead}>
              <Text style={styles.barLabel}>{t('home.ot')}</Text>
              <Text style={styles.barPct}>
                {Math.round((summary.otRead / OT_TOTAL_CHAPTERS) * 100)}%
              </Text>
            </View>
            <BookProgressBar percent={summary.otRead / OT_TOTAL_CHAPTERS} />
          </View>
          <View style={styles.barCol}>
            <View style={styles.barHead}>
              <Text style={styles.barLabel}>{t('home.nt')}</Text>
              <Text style={styles.barPct}>
                {Math.round((summary.ntRead / NT_TOTAL_CHAPTERS) * 100)}%
              </Text>
            </View>
            <BookProgressBar percent={summary.ntRead / NT_TOTAL_CHAPTERS} />
          </View>
        </View>

        {/* 오늘의 읽기 카드 - 글과 버튼을 한 줄에 둔다, 아래 항목이 더 보이도록 */}
        <View style={styles.card}>
          <View style={styles.cardLeft}>
            <Text style={styles.cardLabel}>{t('home.todaysReading')}</Text>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {/* 완독 횟수는 역본을 합친 수다 — 이 역본의 회차 번호(cycle - 1)로 말하면
                  개역한글 1독 + WEB 1독을 한 사람에게 "1독 완료"로 줄어 보인다 */}
              {recLabel ??
                (completed > 0 ? t('home.roundDone', { n: completed }) : t('home.allDone'))}
            </Text>
            {rec && recLabel ? (
              <Text style={styles.cardSub}>
                {t('home.readingMeta', { n: rec.count, min: rec.count * 4 })}
              </Text>
            ) : null}
          </View>
          <Pressable
            style={styles.cardBtn}
            onPress={() =>
              rec
                ? router.push(`/reader/${rec.bookOrder}/${rec.startChapter}`)
                : router.push('/records')
            }
            accessibilityRole="button"
          >
            <Text style={styles.cardBtnText}>
              {rec ? t('home.readNow') : t('home.openTracker')}
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={styles.goalRow}
          onPress={() => router.push('/goal')}
          accessibilityRole="button"
          accessibilityLabel={`${t('home.goal')}: ${scopeLabel} — ${goalStatus}`}
        >
          <View style={styles.goalLeft}>
            <Text style={styles.goalLabel}>{t('home.goal')}</Text>
            <Text style={styles.goalScope}>{scopeLabel} ›</Text>
          </View>
          <View style={styles.goalRight}>
            <Text
              style={[
                styles.goalStatus,
                (goalStats.behind > 0 || goalStats.overdue) && styles.goalBehind,
              ]}
            >
              {goalStatus}
            </Text>
            <Text style={styles.goalMeta}>{goalMeta}</Text>
          </View>
        </Pressable>

        <View style={styles.streakRow}>
          <Text style={styles.streakText}>{t('home.dayStreak', { n: streak })}</Text>
          <Text style={styles.streakHint}>
            {best > streak ? t('home.bestStreak', { n: best }) : t('home.keepGoing')}
          </Text>
        </View>

        {/*
          다음 미션은 목표를 다 읽은 날에만 내민다.
          늘 띄워 두면 1독도 끝내지 않은 사람에게 날마다 "다음은 3독"이 보인다 — 오늘 읽을
          분량 옆에서 그것은 격려가 아니라 짐이다. 다 읽은 자리에서야 다음 목표가 할 말이 된다.
          평소에 바꾸고 싶으면 더보기 > 회독 목표로 갈 수 있다(app/(tabs)/more.tsx).
        */}
        {goalStats.done ? (
          <Pressable style={styles.missionRow} onPress={() => router.push('/mission')}>
            <Text style={styles.missionLabel}>{t('home.nextMission')}</Text>
            <Text style={styles.missionValue}>
              {missionTarget != null
                ? t('home.missionGoal', { n: missionTarget })
                : t('home.setGoal')}{' '}
              ›
            </Text>
          </Pressable>
        ) : null}

        {/* 이번 주 */}
        <Text style={styles.section}>{t('home.thisWeek')}</Text>
        <View style={styles.week}>
          {week.map((d, i) => {
            const filled = readSet.has(d);
            const isToday = d === today;
            return (
              <View key={d} style={styles.dayCol}>
                <View
                  style={[
                    styles.dayDot,
                    filled && styles.dayDotFilled,
                    isToday && !filled && styles.dayDotToday,
                  ]}
                />
                <Text style={styles.dayLabel}>{weekdays[i]}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingBottom: 40 },
    topRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 4,
    },
    today: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
    },
    date: { fontSize: 13, color: c.muted },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    ringWrap: { alignItems: 'center', marginVertical: 16 },
    versionNote: {
      fontSize: 12,
      color: c.muted,
      textAlign: 'center',
      marginTop: 6,
    },
    ringHint: { fontSize: 12, color: c.faint, marginTop: 8 },
    bars: { flexDirection: 'row', gap: 16, marginTop: 4 },
    barCol: { flex: 1 },
    barHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 5,
    },
    barLabel: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.5,
      color: c.muted,
    },
    barPct: { fontSize: 12, color: c.textBody, fontWeight: '600' },
    goalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 20,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    goalLeft: { flex: 1 },
    goalRight: { alignItems: 'flex-end' },
    goalLabel: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.5,
      color: c.muted,
    },
    goalScope: { fontSize: 16, fontWeight: '700', color: c.text, marginTop: 3 },
    goalStatus: { fontSize: 14, fontWeight: '700', color: c.text },
    goalBehind: { color: c.accent },
    goalMeta: { fontSize: 12, color: c.faint, marginTop: 3 },
    streakRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      marginTop: 20,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    streakText: { fontSize: 16, fontWeight: '700', color: c.text },
    streakHint: { fontSize: 13, color: c.faint },
    missionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 14,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    missionLabel: { fontSize: 14, color: c.muted },
    missionValue: { fontSize: 15, fontWeight: '700', color: c.accent },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.darkCard,
      borderRadius: 16,
      paddingHorizontal: 18,
      paddingVertical: 14,
      marginTop: 18,
    },
    cardLeft: { flex: 1, paddingRight: 12 },
    cardLabel: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.2,
      color: c.muted,
      textTransform: 'uppercase',
    },
    cardTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: c.onDark,
      marginTop: 4,
    },
    cardSub: { fontSize: 13, color: c.faint, marginTop: 3 },
    cardBtn: {
      // 어두운 카드 위의 알약 단추 - 두 테마 모두에서 카드보다 밝아야 눈에 띈다
      backgroundColor: c.onDark,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    cardBtnText: { fontSize: 14, fontWeight: '700', color: c.darkCard },
    section: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
      marginTop: 28,
      marginBottom: 14,
    },
    week: { flexDirection: 'row', justifyContent: 'space-between' },
    dayCol: { alignItems: 'center', gap: 8 },
    dayDot: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 1.5,
      borderColor: c.borderStrong,
      backgroundColor: 'transparent',
    },
    dayDotFilled: { backgroundColor: c.text, borderColor: c.text },
    dayDotToday: { borderColor: c.text },
    dayLabel: { fontSize: 12, color: c.faint },
  });
