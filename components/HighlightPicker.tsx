import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../lib/i18n';
import { HIGHLIGHT_COLORS, type HighlightColor } from '../src/domain/note';
import { useColors, useStyles, type Colors } from '../lib/theme';

/**
 * 팔레트의 실제 색값 — 본문 위에 깔리므로 글자가 읽히는 밝기로만 고른다.
 *
 * 테마마다 다르다. 어두운 테마에서 밝은 노랑을 그대로 쓰면 그 위의 밝은 글자가 사라진다
 * (src/domain/theme.ts, theme.test.ts의 '하이라이트 위에서 본문이 읽힌다').
 */
export function highlightFill(c: Colors): Record<HighlightColor, string> {
  return {
    yellow: c.highlightYellow,
    green: c.highlightGreen,
    blue: c.highlightBlue,
    pink: c.highlightPink,
  };
}

export interface VerseRange {
  from: number;
  to: number;
}

interface Props {
  /** 색을 고를 절 범위. null이면 닫힌다 */
  range: VerseRange | null;
  /** 그 절들에 공통으로 그어진 색. 서로 다르면 null이다 */
  current: HighlightColor | null;
  onPick: (color: HighlightColor | null) => void;
  onClose: () => void;
}

/**
 * 절 하이라이트 색 선택 (FR-22).
 *
 * 같은 색을 다시 누르면 뗀다 — 떼는 버튼을 따로 찾지 않아도 되게.
 */
export function HighlightPicker({ range, current, onPick, onClose }: Props) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  // 한 절이면 "3절에", 여러 절이면 "3~7절에" — 무엇에 긋는지가 분명해야 한다
  const title =
    range === null
      ? ''
      : range.from === range.to
        ? t('reader.highlightTitle', { verse: range.from })
        : t('reader.highlightRangeTitle', {
            from: Math.min(range.from, range.to),
            to: Math.max(range.from, range.to),
          });

  return (
    <Modal visible={range !== null} animationType="fade" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button">
        <View style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.row}>
            {HIGHLIGHT_COLORS.map((color) => {
              const on = current === color;
              return (
                <Pressable
                  key={color}
                  style={[
                    styles.swatch,
                    { backgroundColor: highlightFill(c)[color] },
                    on && styles.swatchOn,
                  ]}
                  onPress={() => range !== null && onPick(on ? null : color)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={color}
                />
              );
            })}
          </View>
          <Text style={styles.hint}>
            {t(current === null ? 'reader.highlightHint' : 'reader.highlightOffHint')}
          </Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0,0,0,0.3)',
    },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      paddingHorizontal: 24,
      paddingTop: 18,
      paddingBottom: 30,
    },
    title: { fontSize: 15, fontWeight: '700', color: c.text },
    row: { flexDirection: 'row', gap: 14, marginTop: 16 },
    swatch: {
      width: 52,
      height: 52,
      borderRadius: 26,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchOn: { borderColor: c.accent },
    hint: { fontSize: 12, color: c.muted, marginTop: 14 },
  });
