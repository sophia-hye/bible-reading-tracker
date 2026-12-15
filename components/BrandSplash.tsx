import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';

/**
 * 네이티브 스플래시를 이어받는 화면.
 *
 * 네이티브 스플래시(app.json)는 이미지 한 장을 가운데 놓는 것밖에 못 한다. 글자를 그림에
 * 구워 넣으면 기기 폭마다 크기가 달라져 어긋나므로, 이름과 구절은 여기서 글자로 그린다.
 *
 * 로고는 네이티브 쪽과 **같은 파일을 같은 크기(180)로 화면 정중앙에** 둔다. 그래야 네이티브
 * 스플래시가 사라지는 순간 로고가 제자리에 머물고, 글자만 뒤따라 떠오른다 - 로고가 한 번
 * 튀어 오르면 공들인 첫인상이 도리어 엉성해 보인다.
 */

const LOGO = require('../assets/splash-icon.png');

/** 네이티브 스플래시와 같은 값. 바꾸려면 app.json의 imageWidth도 같이 고쳐야 한다 */
const LOGO_SIZE = 180;

/** 글자가 떠오르는 데 걸리는 시간 */
const TEXT_IN_MS = 420;

/** 글자가 다 뜬 뒤 구절을 읽을 수 있게 머무는 시간. 켤 때마다 더해지는 시간이라 짧게 둔다 */
const HOLD_MS = 800;

/** 화면 전체가 사라지는 시간 */
const FADE_OUT_MS = 350;

interface Props {
  /** 저장소를 다 읽어 보낼 화면이 정해졌는지. 그 전에는 글자를 띄우지 않는다 */
  readonly ready: boolean;
  /** 다 사라진 뒤 1회 - 부모가 이 화면을 트리에서 걷어낸다 */
  readonly onDone: () => void;
}

export default function BrandSplash({ ready, onDone }: Props) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const textIn = useRef(new Animated.Value(0)).current;
  const screenOut = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!ready) return;

    // 글자가 뜨고 -> 잠깐 머물고 -> 화면째 사라진다. 한 묶음으로 돌려야 중간에
    // 끊겨도 순서가 뒤집히지 않는다
    const show = Animated.sequence([
      Animated.timing(textIn, {
        toValue: 1,
        duration: TEXT_IN_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.delay(HOLD_MS),
      Animated.timing(screenOut, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    show.start(({ finished }) => {
      if (finished) onDone();
    });

    // 화면을 떠나면 애니메이션도 멈춘다 - 사라진 뒤에 onDone이 불리면 안 된다
    return () => show.stop();
  }, [ready, textIn, screenOut, onDone]);

  const rise = textIn.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });

  return (
    <Animated.View
      style={[styles.fill, { opacity: screenOut }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.center}>
        <View>
          <Image source={LOGO} style={styles.logo} resizeMode="contain" />
          <Animated.View
            style={[styles.nameWrap, { opacity: textIn, transform: [{ translateY: rise }] }]}
          >
            <Text style={styles.name}>한장한절</Text>
            <Text style={styles.tagline}>One Chapter, One Verse</Text>
          </Animated.View>
        </View>
      </View>

      <Animated.View
        style={[
          styles.verseWrap,
          { bottom: insets.bottom + 36, opacity: textIn, transform: [{ translateY: rise }] },
        ]}
      >
        <Text style={styles.verse}>{t('splash.verse')}</Text>
        <Text style={styles.verseRef}>{t('splash.verseRef')}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // 네이티브 스플래시와 같은 종이색. 다르면 넘어가는 순간 색이 한 번 번쩍인다
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#FAF9F6' },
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
  // 로고 아래에 겹쳐 놓는다 - 흐름에 넣으면 로고가 위로 밀려 네이티브 쪽과 어긋난다.
  // 좌우로 넉넉히 넓혀 영문 한 줄이 잘리지 않게 한다
  nameWrap: { position: 'absolute', top: LOGO_SIZE + 16, left: -140, right: -140, alignItems: 'center' },
  name: { fontSize: 26, fontWeight: '600', color: '#1A1A1A', letterSpacing: 2 },
  tagline: { marginTop: 8, fontSize: 11, color: '#8A8782', letterSpacing: 2.5 },
  verseWrap: { position: 'absolute', left: 32, right: 32, alignItems: 'center' },
  verse: { fontSize: 14, lineHeight: 23, color: '#6F6B66', textAlign: 'center' },
  verseRef: { marginTop: 8, fontSize: 11, color: '#A8A39C', letterSpacing: 1 },
});
