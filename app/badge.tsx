import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { showCelebrationAd } from '../lib/ads/ads';
import { celebrationOrigin } from '../lib/ads/celebrationOrigin';
import { useLocale, useT } from '../lib/i18n';
import { useShowsAds } from '../lib/store/premiumStore';
import { useReduceMotion } from '../lib/useReduceMotion';
import { useReadingStore } from '../lib/store/readingStore';
import { BADGES, badgeText } from '../src/domain/achievements';
import { useStyles, useColors, type Colors } from '../lib/theme';

// 화면이 밀려 들어오는 동안은 연출이 보이지 않는다 - 다 들어온 뒤에 시작한다
const ENTER_DELAY_MS = 180;
const POP_MS = 460;
const RISE_MS = 240;
const STAGGER_MS = 70;

export default function BadgeModal() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const newBadge = useReadingStore((s) => s.newBadge);
  const clearBadge = useReadingStore((s) => s.clearBadge);
  const def = BADGES.find((b) => b.key === newBadge);
  // 권한 판정이 끝나기 전에는 광고를 띄우지 않는다 — 기기를 바꾼 프리미엄 사용자가
  // 복원되기 전에 광고를 보는 일이 없게
  const showsAds = useShowsAds();
  // 빠르게 두 번 누르면 close가 같은 틱에 두 번 돌아 전면광고가 겹친다(AdMob 과다 노출)
  const closing = useRef(false);

  // 배지가 톡 튀어나오고 글이 차례로 든다 (FR-08의 획득 애니메이션).
  // 배경은 건드리지 않는다 - 화면이 밀려 들어올 때 이미 덮인다.
  const reduceMotion = useReduceMotion();
  const pop = useRef(new Animated.Value(0)).current;
  const kicker = useRef(new Animated.Value(0)).current;
  const title = useRef(new Animated.Value(0)).current;
  const desc = useRef(new Animated.Value(0)).current;
  const actions = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // null은 아직 설정을 모른다는 뜻이다 - 움직였다 멈추는 깜빡임을 피해 기다린다
    if (reduceMotion === null) return;
    const values = [pop, kicker, title, desc, actions];
    if (reduceMotion) {
      values.forEach((value) => value.setValue(1));
      return;
    }

    const rise = (value: Animated.Value): Animated.CompositeAnimation =>
      Animated.timing(value, {
        toValue: 1,
        duration: RISE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });

    const show = Animated.sequence([
      Animated.delay(ENTER_DELAY_MS),
      Animated.parallel([
        // back 이징이 살짝 넘겼다 돌아온다 - 받은 느낌은 여기서 난다
        Animated.timing(pop, {
          toValue: 1,
          duration: POP_MS,
          easing: Easing.out(Easing.back(1.7)),
          useNativeDriver: true,
        }),
        Animated.stagger(STAGGER_MS, [rise(kicker), rise(title), rise(desc), rise(actions)]),
      ]),
    ]);

    show.start();
    // 화면을 떠나면 멈춘다 - 사라진 뷰를 계속 움직이게 두지 않는다
    return () => show.stop();
  }, [reduceMotion, pop, kicker, title, desc, actions]);

  /** 아래에서 떠오르는 줄 */
  const from = (value: Animated.Value, distance: number) => ({
    opacity: value,
    transform: [
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
    ],
  });

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    clearBadge();
    router.back();
    // 축하를 다 읽고 나간 뒤에 띄운다 — 하루 상한과 쿨다운은 정책 모듈이 지킨다(FR-47).
    // 앱 로드·종료 시점이 아니므로 AdMob 정책에 걸리지 않는다.
    void showCelebrationAd({ placement: celebrationOrigin(), showsAds });
  };

  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <Animated.View
          style={[
            styles.star,
            {
              opacity: pop,
              transform: [
                { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
              ],
            },
          ]}
        >
          <Ionicons name="star" size={34} color={c.onDark} />
        </Animated.View>
        <Animated.Text style={[styles.kicker, from(kicker, 8)]}>{t('badge.kicker')}</Animated.Text>
        <Animated.Text style={[styles.title, from(title, 10)]}>
          {def ? badgeText(def.name, locale) : t('badge.fallback')}
        </Animated.Text>
        <Animated.Text style={[styles.desc, from(desc, 10)]}>
          {def ? badgeText(def.desc, locale) : ''}
        </Animated.Text>
        <Animated.View style={[styles.actionBox, from(actions, 12)]}>
          <Pressable style={styles.primary} onPress={close}>
            <Text style={styles.primaryText}>{t('badge.share')}</Text>
          </Pressable>
          <Pressable onPress={close}>
            <Text style={styles.ghost}>{t('badge.keepReading')}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(20,20,20,0.92)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
    },
    card: {
      backgroundColor: c.bg,
      borderRadius: 22,
      padding: 28,
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    star: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: c.darkCard,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    kicker: {
      fontSize: 11,
      letterSpacing: 1.5,
      color: c.accent,
      fontWeight: '700',
      textTransform: 'uppercase',
    },
    title: { fontSize: 26, fontWeight: '700', color: c.text, marginTop: 8 },
    desc: { fontSize: 14, color: c.muted, marginTop: 8, textAlign: 'center' },
    actionBox: { alignSelf: 'stretch', alignItems: 'center' },
    primary: {
      backgroundColor: c.accent,
      borderRadius: 26,
      paddingVertical: 15,
      alignItems: 'center',
      alignSelf: 'stretch',
      marginTop: 22,
    },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    ghost: { color: c.muted, fontSize: 14, marginTop: 14 },
  });
