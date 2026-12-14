import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../lib/i18n';
import { HIGHLIGHT_COLORS, type HighlightColor } from '../src/domain/note';

/** 팔레트의 실제 색값 — 본문 위에 깔리므로 글자가 읽히는 밝기로만 고른다 */
export const HIGHLIGHT_FILL: Record<HighlightColor, string> = {
  yellow: '#FFF3BF',
  green: '#D8F3DC',
  blue: '#D7E9FB',
  pink: '#FCE1EC',
};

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
  const t = useT();
  // 한 절이면 "3절에", 여러 절이면 "3~7절에" — 무엇에 긋는지가 분명해야 한다
  const title =
    range === null
      ? ''
      : range.from === range.to
        ? t('reader.highlightTitle', { verse: range.from })
        : t('reader.highlightRangeTitle', { from: Math.min(range.from, range.to), to: Math.max(range.from, range.to) });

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
                  style={[styles.swatch, { backgroundColor: HIGHLIGHT_FILL[color] }, on && styles.swatchOn]}
                  onPress={() => range !== null && onPick(on ? null : color)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={color}
                />
              );
            })}
          </View>
          <Text style={styles.hint}>{t(current === null ? 'reader.highlightHint' : 'reader.highlightOffHint')}</Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 30,
  },
  title: { fontSize: 15, fontWeight: '700', color: '#111' },
  row: { flexDirection: 'row', gap: 14, marginTop: 16 },
  swatch: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: '#B91C1C' },
  hint: { fontSize: 12, color: '#8A8780', marginTop: 14 },
});
