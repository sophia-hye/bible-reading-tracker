// 시작 화면의 "글자가 떨어지는" 아트 (Figma 00 Start). 위 군집 → 가는 줄기 → 아래로 퍼짐.
//
// 글자 배치는 결정론적 시드로 한 번만 만든다(렌더마다 같은 그림). 애니메이션은 그 배치를
// 그대로 둔 채 **도착 전 위치에서 제자리로 내려오게** 하는 것뿐이다 — 끝난 모습이 예전의
// 정적 아트와 픽셀 단위로 같아야 화면이 흔들리지 않는다.
//
// 어떻게 도착하는가 (박자는 src/domain/fallingArt.ts, 그 테스트가 약속을 지킨다):
//   - **한두 개씩 떨어진다.** 글자 열 개만 하늘에서 또렷이 내려오고, 한 번에 공중에 있는
//     것은 한둘뿐이다. 300개를 전부 하나씩 떨어뜨리면 30초가 넘고, 예전처럼 y 위치로
//     시차를 주면 같은 높이의 글자들이 한 몸처럼 움직여 뭉텅이로 나타난다.
//   - **나머지는 번져 나온다.** 제자리에서 투명도만 서서히 올라간다. 위에서 아래로 세 겹이
//     조금씩 늦게 나타나 그림이 천천히 드러난다.
//
// 구현 선택:
//   - 애니메이션 값은 **하나**다(0→1 시계). 글자마다 Animated.Value를 두면 300개가 되고,
//     각자 start/stop을 해야 해서 화면을 떠날 때 새는 타이머가 생긴다. 대신 글자마다
//     제 구간으로 보간해 시차를 만든다.
//   - 투명도를 글자마다 애니메이션하는 것은 **떨어지는 열 개뿐**이다. 나머지 290개는 겹
//     단위(세 개)로 묶어 한 번에 번지게 한다 — 290개에 보간 노드를 달면 저가 기기에서
//     첫 화면이 끊긴다. 겹 안에서는 글자가 함께 나타나지만, 투명도가 0에서 아주 느리게
//     오르는 동안은 경계가 보이지 않는다.
//   - useNativeDriver: 300개를 JS 스레드에서 매 프레임 계산하면 첫 화면부터 끊긴다.
//   - 접근성: 동작 줄이기(Reduce Motion)를 켠 기기에서는 애니메이션을 건너뛰고 완성된
//     모습을 바로 보여 준다. 멈춰 있는 그림이 이 화면의 본래 모습이라 잃는 것이 없다.

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, type TextStyle } from 'react-native';
import { useReduceMotion } from '../lib/useReduceMotion';
import {
  BLOOM_LAYERS,
  FALLER_COUNT,
  TOTAL_MS,
  bloomRamp,
  fallerTimings,
  layerOfDepth,
  pickFallerIndices,
} from '../src/domain/fallingArt';
import { useStyles, useColors, type Colors } from '../lib/theme';

const SERIF = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

/** 글자가 화면 밖에서 출발하도록 아트 높이에 더하는 여유 */
const SKY_MARGIN = 160;

/** 번져 나오는 겹이 함께 내려앉는 거리(px) — 숨결만큼만 */
const BLOOM_DRIFT = 6;

/** 떨어지는 느낌(점점 빨라짐)을 보간 구간으로 흉내 낸다 — u^1.8의 표본 */
const FALL_CURVE = [0, 0.055, 0.19, 0.4, 0.68, 1] as const;

/** 떨어지는 글자가 또렷해지는 구간 — 제 낙하의 앞 3분의 1 안에 다 보인다 */
const FALLER_FADE = 0.34;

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

/** 한 글자의 생김새 — 떨어지는 글자와 배경 글자가 같은 식을 써야 끝 모습이 같다 */
function glyphStyle(glyph: Glyph, c: Colors): TextStyle {
  return {
    position: 'absolute',
    left: `${glyph.x}%`,
    top: `${glyph.y}%`,
    fontSize: glyph.size,
    color: glyph.red ? c.accent : c.text,
    fontFamily: SERIF,
    fontStyle: 'italic',
    transform: [{ rotate: `${glyph.rot}deg` }],
  };
}

// ── 어느 글자가 떨어지고 어느 글자가 번져 나오는가 (한 번만, 결정론적) ──

const FALLER_INDICES = pickFallerIndices(
  FALLING_GLYPHS.map((g) => g.y / 100),
  FALLER_COUNT,
);
const FALLER_TIMINGS = fallerTimings();
const IS_FALLER = new Set(FALLER_INDICES);

/** 배경 글자를 깊이에 따라 세 겹으로 — 위 겹이 먼저 나타난다 */
const BLOOM_GROUPS: Glyph[][] = Array.from({ length: BLOOM_LAYERS }, () => []);
FALLING_GLYPHS.forEach((glyph, index) => {
  if (IS_FALLER.has(index)) return;
  BLOOM_GROUPS[layerOfDepth(glyph.y / 100)]!.push(glyph);
});

export interface FallingGlyphsProps {
  /** 애니메이션이 끝났을 때 — 버튼을 그때 보여 주려고 */
  onSettled?: () => void;
  style?: object;
}

export function FallingGlyphs({ onSettled, style }: FallingGlyphsProps): React.ReactElement {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const clock = useRef(new Animated.Value(0)).current;
  const [height, setHeight] = useState(0);
  const reduceMotion = useReduceMotion();
  const settled = useRef(onSettled);
  settled.current = onSettled;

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
      duration: TOTAL_MS,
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
      style={[styles.box, style]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      {height === 0 ? null : (
        <>
          {/* 배경 — 제자리에서 서서히 번져 나온다 (겹마다 노드 하나) */}
          {BLOOM_GROUPS.map((glyphs, layer) => {
            const { from, to } = bloomRamp(layer);
            return (
              <Animated.View
                key={`bloom-${layer}`}
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    opacity: clock.interpolate({
                      inputRange: [from, to],
                      outputRange: [0, 1],
                      extrapolate: 'clamp',
                    }),
                    transform: [
                      {
                        translateY: clock.interpolate({
                          inputRange: [from, to],
                          outputRange: [-BLOOM_DRIFT, 0],
                          extrapolate: 'clamp',
                        }),
                      },
                    ],
                  },
                ]}
              >
                {glyphs.map((glyph, i) => (
                  <Text
                    key={`g-${layer}-${i}`}
                    allowFontScaling={false}
                    style={[glyphStyle(glyph, c), { opacity: glyph.op }]}
                  >
                    {glyph.ch}
                  </Text>
                ))}
              </Animated.View>
            );
          })}

          {/* 하늘에서 내려오는 글자 — 한 번에 한둘 */}
          {FALLER_INDICES.map((glyphIndex, n) => {
            const glyph = FALLING_GLYPHS[glyphIndex]!;
            const { startMs, endMs } = FALLER_TIMINGS[n]!;
            const start = startMs / TOTAL_MS;
            const span = (endMs - startMs) / TOTAL_MS;
            const stops = FALL_CURVE.map((_, k) => start + (span * k) / (FALL_CURVE.length - 1));
            return (
              <Animated.Text
                key={`fall-${glyphIndex}`}
                allowFontScaling={false}
                style={[
                  glyphStyle(glyph, c),
                  {
                    // 떨어지는 동안 또렷해진다 — 하늘에서 불쑥 나타나지 않게
                    opacity: clock.interpolate({
                      inputRange: [start, start + span * FALLER_FADE],
                      outputRange: [0, glyph.op],
                      extrapolate: 'clamp',
                    }),
                    transform: [
                      {
                        translateY: clock.interpolate({
                          inputRange: stops,
                          outputRange: FALL_CURVE.map((p) => -fall * (1 - p)),
                          extrapolate: 'clamp',
                        }),
                      },
                      { rotate: `${glyph.rot}deg` },
                    ],
                  },
                ]}
              >
                {glyph.ch}
              </Animated.Text>
            );
          })}
        </>
      )}
    </Animated.View>
  );
}

/** 애니메이션 길이 — 화면이 버튼을 언제 띄울지 계산할 때 쓴다 */
export const FALLING_GLYPHS_DURATION_MS = TOTAL_MS;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    // 글자는 화면 밖(아트 위쪽)에서 출발한다 — 넘치는 동안 제목 위에 찍히지 않게 잘라낸다
    box: { position: 'relative', overflow: 'hidden' },
  });
