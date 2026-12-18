import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { useStyles, type Colors } from '../lib/theme';

/**
 * 네이티브 스플래시를 이어받는 화면.
 *
 * 네이티브 스플래시(app.json)는 이미지 한 장을 가운데 놓는 것밖에 못 한다. 글자를 그림에
 * 구워 넣으면 기기 폭마다 크기가 달라져 어긋나므로, 이름과 구절은 여기서 글자로 그린다.
 *
 * 로고는 네이티브 쪽과 **같은 파일을 같은 크기(180)로 화면 정중앙에** 둔다. 그래야 네이티브
 * 스플래시가 사라지는 순간 로고가 제자리에 머물고, 나머지가 그 위아래로 붙는다 - 로고가 한 번
 * 튀어 오르면 공들인 첫인상이 도리어 엉성해 보인다.
 *
 * 글자는 한꺼번에 뜨지 않고 이름 -> 영문 -> 선 -> 구절 순으로 조금씩 늦게 든다. 같이 뜨면
 * 정보가 한 덩어리로 보이지만, 차례로 들면 눈이 그 순서대로 따라 읽는다.
 */

const LOGO = require('../assets/splash-icon.png');

/** 네이티브 스플래시와 같은 값. 바꾸려면 app.json의 imageWidth도 같이 고쳐야 한다 */
const LOGO_SIZE = 180;

/** 글자 한 줄이 떠오르는 데 걸리는 시간 */
const RISE_MS = 460;

/** 줄과 줄 사이의 시차 */
const STAGGER_MS = 130;

/** 다 뜬 뒤 구절을 읽을 수 있게 머무는 시간. 켤 때마다 더해지는 시간이라 길게 두지 않는다 */
const HOLD_MS = 700;

/** 화면 전체가 걷히는 시간 */
const FADE_OUT_MS = 420;

interface Props {
  /** 저장소를 다 읽어 보낼 화면이 정해졌는지. 그 전에는 글자를 띄우지 않는다 */
  readonly ready: boolean;
  /** 다 걷힌 뒤 1회 - 부모가 이 화면을 트리에서 걷어낸다 */
  readonly onDone: () => void;
}

export default function BrandSplash({ ready, onDone }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const t = useT();

  // 네 줄이 차례로 든다. 한 값으로 묶으면 시차를 줄 수 없다
  const name = useRef(new Animated.Value(0)).current;
  const tagline = useRef(new Animated.Value(0)).current;
  const rule = useRef(new Animated.Value(0)).current;
  const verse = useRef(new Animated.Value(0)).current;

  // 로고는 글자가 드는 내내 아주 조금 커진다. 멈춰 있는 화면과 숨 쉬는 화면의 차이다
  const grow = useRef(new Animated.Value(0)).current;
  const leave = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!ready) return;

    const rise = (value: Animated.Value): Animated.CompositeAnimation =>
      Animated.timing(value, {
        toValue: 1,
        duration: RISE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });

    const show = Animated.parallel([
      Animated.timing(grow, {
        toValue: 1,
        duration: RISE_MS + STAGGER_MS * 3 + HOLD_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.stagger(STAGGER_MS, [rise(name), rise(tagline), rise(rule), rise(verse)]),
    ]);

    const sequence = Animated.sequence([
      show,
      Animated.delay(HOLD_MS),
      Animated.timing(leave, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    sequence.start(({ finished }) => {
      if (finished) onDone();
    });

    // 화면을 떠나면 애니메이션도 멈춘다 - 사라진 뒤에 onDone이 불리면 안 된다
    return () => sequence.stop();
  }, [ready, name, tagline, rule, verse, grow, leave, onDone]);

  /** 아래에서 떠오르는 줄 */
  const from = (value: Animated.Value, distance: number) => ({
    opacity: value,
    transform: [
      {
        translateY: value.interpolate({
          inputRange: [0, 1],
          outputRange: [distance, 0],
        }),
      },
    ],
  });

  const logoScale = grow.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  // 걷힐 때 화면이 살짝 다가오며 사라진다 - 그냥 흐려지는 것보다 "넘어간다"는 느낌이 산다
  const leaveScale = leave.interpolate({
    inputRange: [0, 1],
    outputRange: [1.04, 1],
  });
  const ruleWidth = rule.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  return (
    <Animated.View
      style={[styles.fill, { opacity: leave, transform: [{ scale: leaveScale }] }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.center}>
        <View>
          <Animated.View style={[styles.nameWrap, from(name, -10)]}>
            <Text style={styles.name}>한장한절</Text>
          </Animated.View>

          <Animated.Image
            source={LOGO}
            style={[styles.logo, { transform: [{ scale: logoScale }] }]}
            resizeMode="contain"
          />

          <View style={styles.belowLogo}>
            <Animated.Text style={[styles.tagline, from(tagline, 10)]}>
              One Chapter, One Verse
            </Animated.Text>
            <Animated.View
              style={[styles.rule, { opacity: rule, transform: [{ scaleX: ruleWidth }] }]}
            />
          </View>
        </View>
      </View>

      <Animated.View style={[styles.verseWrap, { bottom: insets.bottom + 40 }, from(verse, 12)]}>
        <Text style={styles.verse}>{t('splash.verse')}</Text>
        <Text style={styles.verseRef}>{t('splash.verseRef')}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    // zIndex를 못박는다 - 형제로 뒤에 놓는 것만으로는 부족하다. expo-router가 쓰는
    // 네이티브 화면 컨테이너(react-native-screens)가 그 위를 덮어, 화면은 멀쩡히 그려지고
    // 애니메이션도 끝까지 도는데 눈에는 아무것도 안 보이는 일이 생긴다.
    // 종이색은 네이티브 스플래시와 같아야 한다 - 다르면 넘어가는 순간 색이 한 번 번쩍인다
    fill: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 100,
      elevation: 100,
      backgroundColor: c.bg,
    },
    center: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logo: { width: LOGO_SIZE, height: LOGO_SIZE },
    // 이름과 영문은 로고에 겹쳐 놓는다 - 흐름에 넣으면 로고가 밀려 네이티브 쪽과 어긋난다.
    // 좌우로 넉넉히 넓혀 글자가 잘리지 않게 한다
    nameWrap: {
      position: 'absolute',
      bottom: LOGO_SIZE + 22,
      left: -140,
      right: -140,
      alignItems: 'center',
    },
    name: { fontSize: 34, fontWeight: '700', color: c.text, letterSpacing: 3 },
    belowLogo: {
      position: 'absolute',
      top: LOGO_SIZE + 18,
      left: -140,
      right: -140,
      alignItems: 'center',
    },
    tagline: {
      fontSize: 11,
      fontWeight: '500',
      color: c.muted,
      letterSpacing: 4,
      textTransform: 'uppercase',
    },
    // 선은 폭을 0에서 늘리는 대신 가로로 눌러 둔 것을 편다 - 네이티브 드라이버로 돌리려면
    // width가 아니라 scaleX여야 한다
    rule: {
      marginTop: 18,
      width: 56,
      height: 1,
      backgroundColor: c.borderStrong,
    },
    verseWrap: {
      position: 'absolute',
      left: 36,
      right: 36,
      alignItems: 'center',
    },
    verse: {
      fontSize: 15,
      lineHeight: 25,
      color: c.muted,
      textAlign: 'center',
    },
    verseRef: {
      marginTop: 10,
      fontSize: 11,
      color: c.faint,
      letterSpacing: 1.5,
    },
  });
