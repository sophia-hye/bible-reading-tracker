// 시작 화면의 "글자가 떨어지는" 아트 (Figma 00 Start). 위 군집 → 가는 줄기 → 아래로 퍼짐.
//
// 글자 배치는 결정론적 시드로 한 번만 만든다(렌더마다 같은 그림). 애니메이션은 그 배치를
// 그대로 둔 채 **도착 전 위치에서 제자리로 내려오게** 하는 것뿐이다 — 끝난 모습이 예전의
// 정적 아트와 픽셀 단위로 같아야 화면이 흔들리지 않는다.
//
// 구현 선택:
//   - 애니메이션 값은 **하나**다(0→1 시계). 글자마다 Animated.Value를 두면 300개가 되고,
//     각자 start/stop을 해야 해서 화면을 떠날 때 새는 타이머가 생긴다. 대신 글자마다
//     제 구간([지연, 지연+SPAN])으로 보간해 시차를 만든다.
//   - 투명도는 글자마다 애니메이션하지 않고 **바깥 한 겹**에서 한 번만 한다. 글자별로
//     두면 보간 노드가 두 배가 되는데, 눈에 보이는 차이는 없다.
//   - useNativeDriver: 300개를 JS 스레드에서 매 프레임 계산하면 첫 화면부터 끊긴다.
//   - 접근성: 동작 줄이기(Reduce Motion)를 켠 기기에서는 애니메이션을 건너뛰고 완성된
//     모습을 바로 보여 준다. 멈춰 있는 그림이 이 화면의 본래 모습이라 잃는 것이 없다.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

/** 전체 길이 — 사용자가 버튼을 기다리는 시간이라 2~3초를 넘기지 않는다 */
const DURATION_MS = 2500;

/** 글자 하나가 떨어지는 데 쓰는 시간(전체 길이에 대한 비율) */
const SPAN = 0.42;

/** 마지막 글자가 출발하는 시점. SPAN과 합쳐 1을 넘지 않아야 한다 */
const LAST_START = 1 - SPAN;

/** 글자가 화면 밖에서 출발하도록 아트 높이에 더하는 여유 */
const SKY_MARGIN = 160;

/** 떨어지는 느낌(점점 빨라짐)을 보간 구간으로 흉내 낸다 — u^1.8의 표본 */
const FALL_CURVE = [0, 0.055, 0.19, 0.4, 0.68, 1] as const;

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

/** 깔때기 폭: 위가 넓고 아래로 갈수록 계속 좁아짐 (모래시계 아님). (t: 0=위, 1=아래) */
function funnelHalf(t: number): number {
  const topHalf = 0.42;
  const bottomHalf = 0.03;
  return bottomHalf + (topHalf - bottomHalf) * Math.pow(1 - t, 1.4);
}

function buildGlyphs(): Glyph[] {
  const rnd = mulberry32(20260621);
  const pool = 'abcdefghilmnoprstuvwyABEHILORST';
  const out: Glyph[] = [];
  const N = 300;
  for (let i = 0; i < N; i++) {
    const t = Math.pow(rnd(), 1.7); // 위(t→0)에 더 밀집
    const half = funnelHalf(t);
    let spread = (rnd() * 2 - 1) * half;
    // 몇 개(≈6개)는 깔때기 밖으로 또렷이 벗어나게 — 의도된 아트 느낌
    if (rnd() < 0.02) {
      const side = rnd() < 0.5 ? -1 : 1;
      spread = side * (half + 0.06 + rnd() * 0.08);
    }
    const x = 50 + spread * 100 + (rnd() * 2 - 1) * 4.5; // 손으로 흩뿌린 듯한 흔들림
    const op = Math.max(0.1, 0.9 - t * 0.68 + (rnd() * 0.12 - 0.06)); // 아래로 갈수록 연하게
    out.push({
      ch: pool[Math.floor(rnd() * pool.length)]!,
      x,
      y: t * 100,
      size: 5 + rnd() * 6,
      rot: (rnd() * 2 - 1) * 55,
      op,
      red: rnd() < 0.08,
    });
  }
  return out;
}

const FALLING_GLYPHS = buildGlyphs();

/**
 * 글자가 출발하는 시점. 위쪽 글자가 먼저 닿는다 — 위에서 아래로 쏟아지는 흐름이 되도록.
 * 같은 y의 글자들이 한 몸처럼 움직이지 않게 약간 흩뜨린다.
 */
function startOf(glyph: Glyph, jitter: number): number {
  const base = (glyph.y / 100) * 0.82 + jitter * 0.18;
  return Math.min(LAST_START, Math.max(0, base)) * LAST_START;
}

export interface FallingGlyphsProps {
  /** 애니메이션이 끝났을 때 — 버튼을 그때 보여 주려고 */
  onSettled?: () => void;
  style?: object;
}

export function FallingGlyphs({ onSettled, style }: FallingGlyphsProps): React.ReactElement {
  const clock = useRef(new Animated.Value(0)).current;
  const [height, setHeight] = useState(0);
  /** null = 아직 모른다. 모르는 채로 시작하면 설정을 켠 사용자에게 한 번 흔들린다 */
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const settled = useRef(onSettled);
  settled.current = onSettled;

  // 시차를 글자마다 고정해 둔다 — 렌더마다 다시 뽑으면 보간 구간이 바뀌어 튄다
  const starts = useMemo(() => {
    const rnd = mulberry32(777);
    return FALLING_GLYPHS.map((g) => startOf(g, rnd()));
  }, []);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (alive) setReduceMotion(on);
      })
      .catch(() => {
        // 물어볼 수 없으면 애니메이션을 보여 준다 — 기본 동작이다
        if (alive) setReduceMotion(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (height === 0 || reduceMotion === null) return;
    if (reduceMotion) {
      clock.setValue(1);
      settled.current?.();
      return;
    }
    clock.setValue(0);
    const run = Animated.timing(clock, {
      toValue: 1,
      duration: DURATION_MS,
      // 시계는 고르게 흐르고, 떨어지는 가속은 글자별 보간이 만든다
      easing: Easing.linear,
      useNativeDriver: true,
    });
    run.start(({ finished }) => {
      if (finished) settled.current?.();
    });
    return () => run.stop();
  }, [height, reduceMotion, clock]);

  const fall = height + SKY_MARGIN;

  return (
    <Animated.View
      // 글자가 제자리로 오는 동안 통째로 번져 나오게 — 글자마다 투명도를 따로 두지 않는다
      style={[styles.box, style, { opacity: clock.interpolate({ inputRange: [0, 0.18], outputRange: [0, 1], extrapolate: 'clamp' }) }]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      {height === 0
        ? null
        : FALLING_GLYPHS.map((g, i) => {
            const start = starts[i]!;
            const stops = FALL_CURVE.map((_, k) => start + (SPAN * k) / (FALL_CURVE.length - 1));
            return (
              <Animated.Text
                key={i}
                allowFontScaling={false}
                style={{
                  position: 'absolute',
                  left: `${g.x}%`,
                  top: `${g.y}%`,
                  fontSize: g.size,
                  opacity: g.op,
                  color: g.red ? '#B91C1C' : '#1A1A1A',
                  fontFamily: SERIF,
                  fontStyle: 'italic',
                  transform: [
                    {
                      translateY: clock.interpolate({
                        inputRange: stops,
                        outputRange: FALL_CURVE.map((p) => -fall * (1 - p)),
                        extrapolate: 'clamp',
                      }),
                    },
                    { rotate: `${g.rot}deg` },
                  ],
                }}
              >
                {g.ch}
              </Animated.Text>
            );
          })}
    </Animated.View>
  );
}

/** 애니메이션 길이 — 화면이 버튼을 언제 띄울지 계산할 때 쓴다 */
export const FALLING_GLYPHS_DURATION_MS = DURATION_MS;

const styles = StyleSheet.create({
  // 글자는 화면 밖(아트 위쪽)에서 출발한다 — 넘치는 동안 제목 위에 찍히지 않게 잘라낸다
  box: { position: 'relative', overflow: 'hidden' },
});
