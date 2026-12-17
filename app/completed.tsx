import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef } from 'react';
import { Alert, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { showCelebrationAd } from '../lib/ads/ads';
import { useShowsAds } from '../lib/store/premiumStore';
import { useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { useReduceMotion } from '../lib/useReduceMotion';
import { glyphReveal, pileRanks } from '../src/domain/celebrate';
import { formatDay } from '../src/domain/clockText';
import { TOTAL_CHAPTERS } from '../src/types/bible';
import { useStyles, useColors, type Colors } from '../lib/theme';

// Start 화면에서 떨어진 글자가 "산처럼 쌓인" 모습 (Figma 06 Completed)
interface Glyph {
  ch: string;
  x: number;
  y: number;
  size: number;
  rot: number;
  op: number;
  red: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMountain(): Glyph[] {
  const rnd = mulberry32(72074);
  const pool = 'abcdefghilmnoprstuvwyABEHILORST';
  const out: Glyph[] = [];
  for (let i = 0; i < 80; i++) {
    const t = Math.sqrt(rnd()); // 아래(t→1)로 갈수록 밀도 ↑
    const half = 0.04 + t * 0.46; // 봉우리(좁음) → 바닥(넓음)
    const x = 50 + (rnd() * 2 - 1) * half * 100;
    out.push({
      ch: pool[Math.floor(rnd() * pool.length)]!,
      x,
      y: t * 100,
      size: 9 + rnd() * 10,
      rot: (rnd() * 2 - 1) * 70,
      op: 0.3 + rnd() * 0.6,
      red: rnd() < 0.1,
    });
  }
  return out;
}

const MOUNTAIN = buildMountain();

// 산은 바닥부터 쌓인다. 글자도 산도 고정이라 구간은 한 번만 세면 된다.
const REVEALS = (() => {
  const ranks = pileRanks(MOUNTAIN.map((g) => g.y));
  return ranks.map((rank) => glyphReveal(rank, MOUNTAIN.length, 0.3));
})();

const HEAD_MS = 260;
const PILE_MS = 1500;
const FOOT_MS = 280;

export default function CompletedScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const showsAds = useShowsAds();
  const leaving = useRef(false);

  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    // 홈으로 보내므로 본문·QT 위에 광고가 겹칠 일이 없다 — 축하 자리로 본다
    router.replace('/');
    // 상한·쿨다운은 정책 모듈이 지킨다(FR-47)
    void showCelebrationAd({ placement: 'celebration', showsAds });
  };
  const t = useT();
  const locale = useLocale();
  const completed = useReadingStore((s) => s.completed);
  const round = completed > 0 ? completed : 1;

  // 제목이 들고, 산이 바닥부터 쌓이고, 아래 글이 든다 (FR-28의 회독 완료 축하 연출).
  // 글자마다 Animated.Value를 두지 않는다 - 시계 하나를 80자가 나눠 쓴다.
  const reduceMotion = useReduceMotion();
  const head = useRef(new Animated.Value(0)).current;
  const clock = useRef(new Animated.Value(0)).current;
  const foot = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // null은 아직 설정을 모른다는 뜻이다 - 움직였다 멈추는 깜빡임을 피해 기다린다
    if (reduceMotion === null) return;
    if (reduceMotion) {
      head.setValue(1);
      clock.setValue(1);
      foot.setValue(1);
      return;
    }

    const show = Animated.sequence([
      Animated.timing(head, {
        toValue: 1,
        duration: HEAD_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(clock, {
        toValue: 1,
        duration: PILE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(foot, {
        toValue: 1,
        duration: FOOT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    show.start();
    // 화면을 떠나면 멈춘다 - 사라진 뷰를 계속 움직이게 두지 않는다
    return () => show.stop();
  }, [reduceMotion, head, clock, foot]);

  /** 아래에서 떠오르는 덩어리 */
  const from = (value: Animated.Value, distance: number) => ({
    opacity: value,
    transform: [
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
    ],
  });

  // 글자마다 제 구간에서만 든다. clamp라 구간 밖에서는 끝값에 머문다.
  const glyphAnim = useMemo(
    () =>
      MOUNTAIN.map((g, i) => {
        const { start, end } = REVEALS[i]!;
        const range = { inputRange: [start, end], extrapolate: 'clamp' as const };
        return {
          opacity: clock.interpolate({ ...range, outputRange: [0, g.op] }),
          lift: clock.interpolate({ ...range, outputRange: [12, 0] }),
        };
      }),
    [clock],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <Animated.View style={[styles.top, from(head, 10)]}>
        <Text style={styles.kicker}>{t('done.kicker', { n: round })}</Text>
        <Text style={styles.title}>{t('done.title')}</Text>
      </Animated.View>

      <View style={styles.artBox}>
        {MOUNTAIN.map((g, i) => (
          <Animated.Text
            key={i}
            style={{
              position: 'absolute',
              left: `${g.x}%`,
              top: `${g.y}%`,
              fontSize: g.size,
              opacity: glyphAnim[i]!.opacity,
              color: g.red ? c.accent : c.text,
              transform: [{ rotate: `${g.rot}deg` }, { translateY: glyphAnim[i]!.lift }],
            }}
          >
            {g.ch}
          </Animated.Text>
        ))}
      </View>

      <Animated.View style={[styles.bottom, from(foot, 10)]}>
        <Text style={styles.quote}>{t('done.quote')}</Text>
        <Text style={styles.ref}>{t('done.ref')}</Text>
        <Text style={styles.meta}>
          {t('done.meta', {
            date: formatDay(new Date(), locale),
            chapters: TOTAL_CHAPTERS.toLocaleString(),
            n: round,
          })}
        </Text>
      </Animated.View>

      <Animated.View style={[styles.footer, from(foot, 10)]}>
        <Pressable
          style={styles.primary}
          onPress={() => Alert.alert(t('common.soon'), t('done.shareSoonBody'))}
        >
          <Text style={styles.primaryText}>{t('done.share')}</Text>
        </Pressable>
        <Pressable onPress={leave}>
          <Text style={styles.ghost}>{t('done.restart')}</Text>
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    top: { alignItems: 'center', paddingTop: 24 },
    kicker: {
      fontSize: 12,
      letterSpacing: 1.5,
      color: c.muted,
      textTransform: 'uppercase',
    },
    title: { fontSize: 36, fontWeight: '700', color: c.text, marginTop: 10 },
    artBox: {
      flex: 1,
      alignSelf: 'stretch',
      marginHorizontal: 20,
      marginVertical: 8,
      position: 'relative',
    },
    bottom: { alignItems: 'center', paddingHorizontal: 28 },
    quote: {
      fontSize: 18,
      fontStyle: 'italic',
      color: c.textBody,
      textAlign: 'center',
      lineHeight: 29,
    },
    ref: { fontSize: 12, letterSpacing: 1, color: c.accent, marginTop: 12 },
    meta: { fontSize: 13, color: c.muted, marginTop: 22, textAlign: 'center' },
    footer: {
      paddingHorizontal: 24,
      paddingTop: 20,
      paddingBottom: 16,
      gap: 12,
      alignItems: 'center',
    },
    primary: {
      backgroundColor: c.accent,
      borderRadius: 28,
      paddingVertical: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    primaryText: { color: c.onAccent, fontSize: 16, fontWeight: '700' },
    ghost: { color: c.muted, fontSize: 14, marginTop: 4 },
  });
