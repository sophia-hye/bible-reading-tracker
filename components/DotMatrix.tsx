import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  dotFromDelta,
  dotsBetween,
  dotsInRange,
  fitCols,
  shouldStartDrag,
} from '../src/domain/dotGrid';
import type { SizeStep } from '../src/types/bible';
import { useColors, useStyles, type Colors } from '../lib/theme';

export interface ChapterDot {
  chapter: number;
  sizeStep: SizeStep;
  /** 점 채움 색. null = 미독(연회색 외곽선만) */
  fill: string | null;
}

interface Props {
  title?: string;
  dots: ChapterDot[];
  onToggle: (chapter: number) => void;
  /** 드래그로 지나간 점에 같은 값을 적는다. 주지 않으면 드래그 없이 탭만 동작 */
  onSet?: (chapter: number, read: boolean) => void;
  /** 드래그 한 번이 끝났을 때 1회 — 무거운 뒷처리(집계·동기화)를 여기로 모은다 */
  onSetEnd?: () => void;
  /**
   * 범위 선택 모드 — 시작 점을 누르고 끝 점을 누르면 그 사이를 한 번에 적용한다.
   * 손가락을 끌지 않으므로 시스템 뒤로가기 제스처와 겹치지 않고, 줄이 바뀌는 긴 범위도
   * 두 번으로 끝난다. `onSet`이 없으면(절 단위 트래커처럼) 켜도 평소처럼 탭만 동작한다.
   */
  rangeMode?: boolean;
  /**
   * 범위의 시작 점(1-based)을 밖에서 쥘 때 쓴다 — `onPendingChange`와 함께 준다.
   * 한 화면에 격자가 여럿이면(트래커의 66권) 시작 점은 **한 곳만** 잡혀 있어야 한다.
   * 격자마다 따로 쥐면 다른 책에 잡아 둔 점이 남아, 나중에 그 책을 눌렀을 때
   * 잊은 범위가 적용된다(해제라면 그 장들의 절 기록까지 지워진다).
   * 주지 않으면 격자가 스스로 쥔다(격자가 하나뿐인 절 화면).
   */
  pending?: number | null;
  onPendingChange?: (position: number | null) => void;
  /** 열 수 — 주지 않으면 화면 폭에서 계산한다(제스처 띠를 피한다) */
  cols?: number;
}

const CELL = 32;

/**
 * 화면 폭에 맞춘 점 격자의 가로 길이.
 * 격자는 제스처 띠를 피해 가운데 놓이므로, 위에 붙는 라벨(책 이름)도 같은 폭·같은 정렬을
 * 써야 점과 왼쪽 선이 맞는다. 라벨을 따로 그리는 화면이 이 값을 쓴다.
 */
export function useDotGridWidth(): number {
  const { width } = useWindowDimensions();
  return CELL * fitCols(width, CELL);
}

function diameter(step: SizeStep): number {
  if (step === 0) return 10;
  if (step === 1) return 14;
  return 18;
}

/**
 * 한 책의 장 점 매트릭스 (행=책, 점 크기=장 길이, 채움=읽음/누적 농도). 모바일 10열 wrap.
 * 점 자체는 작아도 셀(32x32) 전체가 탭 영역 → 접근성(설계 §5.2 원칙 6).
 *
 * 좌우로 끌면 지나간 점을 한 번에 체크·해제한다(설계 §5.2):
 * - 기준은 손가락을 내려놓은 셀이다. 격자의 화면 좌표를 재지 않으므로 스크롤 위치나
 *   플랫폼별 좌표계 차이에 흔들리지 않고, 첫 점이 실제로 누른 점과 늘 일치한다.
 * - 의도(체크/해제)는 그 첫 점에서 정해져 드래그가 끝날 때까지 유지된다 — 손이 되돌아와도
 *   깜빡이지 않는다.
 * - 좌표가 띄어 들어와도 사이를 보간해 지나간 점을 빠뜨리지 않는다.
 *
 * memo로 감싼다 — 호출하는 쪽이 `dots`와 콜백을 안정적으로 넘겨야 효과가 있다(BookDotRow 참고).
 */
export const DotMatrix = React.memo(function DotMatrix({
  title,
  dots,
  onToggle,
  onSet,
  onSetEnd,
  rangeMode = false,
  pending: pendingProp,
  onPendingChange,
  cols,
}: Props) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  // 열 수는 화면 폭에서 정한다 — 10열 고정(320pt)이면 좁은 화면에서 양쪽 끝 열이
  // 시스템 뒤로가기 띠에 들어가 그 열에서 시작한 드래그가 화면을 뒤로 넘긴다
  const { width } = useWindowDimensions();
  const columns = cols ?? fitCols(width, CELL);
  // 범위 선택의 시작 점(1-based). 밖에서 쥐면 그 값을 쓴다
  const [ownPending, setOwnPending] = useState<number | null>(null);
  const controlled = onPendingChange !== undefined;
  // 모드가 꺼져 있으면 잡아 둔 점은 보이지도, 쓰이지도 않는다 —
  // 밖에서 치우는 것이 늦어도 눌린 자리에 엉뚱한 강조가 남지 않는다
  const held = controlled ? (pendingProp ?? null) : ownPending;
  const pending = rangeMode ? held : null;
  const setPending = controlled ? onPendingChange : setOwnPending;
  // 드래그 중에만 쓰는 값들 — 다시 렌더할 필요가 없어 ref에 둔다
  const startPosition = useRef<number | null>(null);
  const lastPosition = useRef<number | null>(null);
  const intent = useRef<boolean | null>(null);
  const applied = useRef<Set<number>>(new Set());
  // PanResponder는 한 번만 만들고, 최신 props는 ref로 읽는다
  const latest = useRef({ dots, onSet, onSetEnd, cols: columns, rangeMode });
  useEffect(() => {
    latest.current = { dots, onSet, onSetEnd, cols: columns, rangeMode };
  }, [dots, onSet, onSetEnd, columns, rangeMode]);

  // 모드를 끄거나 점이 줄어들면(다른 장으로 이동) 잡아 둔 시작 점을 버린다 —
  // 남겨 두면 다음에 누른 점과 엉뚱한 범위를 만든다.
  // 밖에서 쥐는 경우는 그쪽이 치운다(여기서 건드리면 부모와 핑퐁이 된다).
  useEffect(() => {
    if (controlled) return;
    setOwnPending((current) =>
      current !== null && (!rangeMode || current > dots.length) ? null : current,
    );
  }, [controlled, rangeMode, dots.length]);

  const responder = useMemo(() => {
    const apply = (position: number) => {
      const { dots: current, onSet: set } = latest.current;
      if (!set || applied.current.has(position)) return;
      const dot = current[position - 1];
      if (!dot) return;
      if (intent.current === null) intent.current = dot.fill === null;
      applied.current.add(position);
      set(dot.chapter, intent.current);
    };

    const layout = () => ({
      cols: latest.current.cols,
      cell: CELL,
      count: latest.current.dots.length,
    });

    const reset = () => {
      startPosition.current = null;
      lastPosition.current = null;
      intent.current = null;
      applied.current = new Set();
    };

    const finish = () => {
      const dragged = applied.current.size > 0;
      reset();
      if (dragged) latest.current.onSetEnd?.();
    };

    return PanResponder.create({
      // 터치가 시작될 때마다 기준점을 비운다(capture는 자식보다 먼저 불린다). 이어서 눌린
      // 칸이 onPressIn으로 자기 번호를 적는다 — 마지막 행의 빈 칸을 눌렀을 때 이전 기준점이
      // 남아 엉뚱한 곳에서 드래그가 시작되는 것을 막는다.
      onStartShouldSetPanResponderCapture: () => {
        // 드래그 중에 두 번째 손가락이 닿아도 기준점을 잃지 않는다 — 잃으면 절반만 적용된 채 멈춘다
        if (lastPosition.current === null) startPosition.current = null;
        return false;
      },
      // 탭은 각 점의 Pressable이 받는다. 가로 드래그일 때만 격자가 가져온다
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        latest.current.onSet != null &&
        // 범위 선택 중에는 끌기를 받지 않는다 — 두 방식이 같은 점을 다투면 결과를 예측할 수 없다
        !latest.current.rangeMode &&
        startPosition.current != null &&
        shouldStartDrag(gesture.dx, gesture.dy),
      onPanResponderGrant: (_event, gesture) => {
        const start = startPosition.current;
        if (start === null) return;
        intent.current = null;
        applied.current = new Set();
        lastPosition.current = start;
        // 누른 점부터 적용 — 의도는 여기서 정해진다
        apply(start);
        const current = dotFromDelta(start, gesture.dx, gesture.dy, layout());
        if (current !== null) {
          for (const position of dotsBetween(start, current, layout())) apply(position);
          lastPosition.current = current;
        }
      },
      onPanResponderMove: (_event, gesture) => {
        const start = startPosition.current;
        const last = lastPosition.current;
        if (start === null || last === null) return;
        const current = dotFromDelta(start, gesture.dx, gesture.dy, layout());
        if (current === null || current === last) return;
        for (const position of dotsBetween(last, current, layout())) apply(position);
        lastPosition.current = current;
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
      // 드래그가 시작되면 JS·네이티브 양쪽에서 스크롤에 빼앗기지 않는다
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
    });
  }, []);

  /**
   * 점 하나를 눌렀을 때.
   * 평소에는 그 점만 토글하고, 범위 선택 모드에서는 첫 번째 탭이 시작 점을 잡고
   * 두 번째 탭이 사이를 모두 적용한다. 같은 점을 다시 누르면 취소다 — 잡아 둔 뒤
   * 그만두고 싶을 때 나갈 길이 있어야 한다.
   */
  const press = (index: number) => {
    const dot = dots[index];
    if (!dot) return;
    const position = index + 1;
    if (!rangeMode || !onSet) {
      onToggle(dot.chapter);
      return;
    }
    if (pending === null) {
      setPending(position);
      return;
    }
    if (pending === position) {
      setPending(null);
      return;
    }
    const start = dots[pending - 1];
    setPending(null);
    if (!start) return;
    // 의도는 시작 점에서 정한다(드래그와 같은 규칙) — 미독에서 시작하면 끝까지 체크
    const read = start.fill === null;
    for (const p of dotsInRange(pending, position, dots.length)) {
      const target = dots[p - 1];
      if (target) onSet(target.chapter, read);
    }
    onSetEnd?.();
  };

  return (
    <View style={[styles.book, { width: CELL * columns }]}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {/* 가운데 두어 양옆에 제스처 띠 이상을 남긴다 — 열 수가 그만큼으로 정해져 있다.
          칸은 왼쪽부터 채우므로 책마다 점의 시작선은 그대로 맞는다. */}
      <View style={styles.grid} {...responder.panHandlers}>
        {dots.map((d, index) => (
          <Pressable
            key={d.chapter}
            // 드래그의 기준점 — 손가락을 내려놓은 칸을 그 칸이 직접 알려준다
            onPressIn={() => {
              startPosition.current = index + 1;
            }}
            onPress={() => press(index)}
            style={[styles.cell, pending === index + 1 && styles.cellPending]}
            hitSlop={4}
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: d.fill !== null,
              selected: pending === index + 1,
            }}
            accessibilityLabel={String(d.chapter)}
          >
            <View
              style={{
                width: diameter(d.sizeStep),
                height: diameter(d.sizeStep),
                borderRadius: diameter(d.sizeStep) / 2,
                borderWidth: 1.5,
                backgroundColor: d.fill ?? 'transparent',
                borderColor: d.fill ?? c.borderStrong,
              }}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
});

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    book: { marginBottom: 18, alignSelf: 'center' },
    title: {
      fontSize: 15,
      fontWeight: '600',
      color: c.textSoft,
      marginBottom: 6,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: {
      width: CELL,
      height: CELL,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // 범위의 시작으로 잡아 둔 칸 — 다음에 누른 점까지가 적용 범위다
    cellPending: { backgroundColor: c.surfaceAlt, borderRadius: 8 },
  });
