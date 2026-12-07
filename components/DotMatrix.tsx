import React, { useEffect, useMemo, useRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { dotFromDelta, dotsBetween, shouldStartDrag } from '../src/domain/dotGrid';
import type { SizeStep } from '../src/types/bible';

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
  cols?: number;
}

const CELL = 32;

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
  cols = 10,
}: Props) {
  // 드래그 중에만 쓰는 값들 — 다시 렌더할 필요가 없어 ref에 둔다
  const startPosition = useRef<number | null>(null);
  const lastPosition = useRef<number | null>(null);
  const intent = useRef<boolean | null>(null);
  const applied = useRef<Set<number>>(new Set());
  // PanResponder는 한 번만 만들고, 최신 props는 ref로 읽는다
  const latest = useRef({ dots, onSet, onSetEnd, cols });
  useEffect(() => {
    latest.current = { dots, onSet, onSetEnd, cols };
  }, [dots, onSet, onSetEnd, cols]);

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

    const layout = () => ({ cols: latest.current.cols, cell: CELL, count: latest.current.dots.length });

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

  return (
    <View style={styles.book}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <View style={[styles.grid, { width: CELL * cols }]} {...responder.panHandlers}>
        {dots.map((d, index) => (
          <Pressable
            key={d.chapter}
            // 드래그의 기준점 — 손가락을 내려놓은 칸을 그 칸이 직접 알려준다
            onPressIn={() => {
              startPosition.current = index + 1;
            }}
            onPress={() => onToggle(d.chapter)}
            style={styles.cell}
            hitSlop={4}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: d.fill !== null }}
            accessibilityLabel={String(d.chapter)}
          >
            <View
              style={{
                width: diameter(d.sizeStep),
                height: diameter(d.sizeStep),
                borderRadius: diameter(d.sizeStep) / 2,
                borderWidth: 1.5,
                backgroundColor: d.fill ?? 'transparent',
                borderColor: d.fill ?? '#CBC9C4',
              }}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  book: { marginBottom: 18 },
  title: { fontSize: 15, fontWeight: '600', color: '#222', marginBottom: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center' },
});
