import { useRouter } from 'expo-router';
import React, { useRef } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { showCelebrationAd } from '../lib/ads/ads';
import { useShowsAds } from '../lib/store/premiumStore';
import { useLocale, useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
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

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Text style={styles.kicker}>{t('done.kicker', { n: round })}</Text>
        <Text style={styles.title}>{t('done.title')}</Text>
      </View>

      <View style={styles.artBox}>
        {MOUNTAIN.map((g, i) => (
          <Text
            key={i}
            style={{
              position: 'absolute',
              left: `${g.x}%`,
              top: `${g.y}%`,
              fontSize: g.size,
              opacity: g.op,
              color: g.red ? c.accent : c.text,
              transform: [{ rotate: `${g.rot}deg` }],
            }}
          >
            {g.ch}
          </Text>
        ))}
      </View>

      <View style={styles.bottom}>
        <Text style={styles.quote}>{t('done.quote')}</Text>
        <Text style={styles.ref}>{t('done.ref')}</Text>
        <Text style={styles.meta}>
          {t('done.meta', {
            date: formatDay(new Date(), locale),
            chapters: TOTAL_CHAPTERS.toLocaleString(),
            n: round,
          })}
        </Text>
      </View>

      <View style={styles.footer}>
        <Pressable
          style={styles.primary}
          onPress={() => Alert.alert(t('common.soon'), t('done.shareSoonBody'))}
        >
          <Text style={styles.primaryText}>{t('done.share')}</Text>
        </Pressable>
        <Pressable onPress={leave}>
          <Text style={styles.ghost}>{t('done.restart')}</Text>
        </Pressable>
      </View>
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
