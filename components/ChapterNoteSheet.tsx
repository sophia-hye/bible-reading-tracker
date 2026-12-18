import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useT } from '../lib/i18n';
import { NOTE_MAX_LENGTH } from '../src/domain/note';
import { useStyles, useColors, type Colors } from '../lib/theme';

interface Props {
  visible: boolean;
  /** 어느 장인지 — 제목에 그대로 쓴다 */
  title: string;
  /** 지금 저장된 메모. 없으면 null */
  note: string | null;
  /** 저장. 빈 글을 넘기면 저장소가 삭제로 받는다 */
  onSave: (body: string) => void;
  onClose: () => void;
}

/**
 * 장 메모 편집 시트 (FR-22).
 *
 * 열 때마다 저장된 글로 초기화한다 — 다른 장으로 옮긴 뒤 열었을 때 앞 장의 글이
 * 남아 있으면 엉뚱한 장에 덮어쓴다.
 */
export function ChapterNoteSheet({ visible, title, note, onSave, onClose }: Props) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const [draft, setDraft] = useState(note ?? '');

  useEffect(() => {
    if (visible) setDraft(note ?? '');
  }, [visible, note]);

  const dirty = draft !== (note ?? '');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
              <Ionicons name="close" size={24} color={c.textSoft} />
            </Pressable>
          </View>

          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={t('reader.notePlaceholder')}
            placeholderTextColor={c.faint}
            multiline
            maxLength={NOTE_MAX_LENGTH}
            textAlignVertical="top"
            autoFocus={note === null}
          />

          <View style={styles.foot}>
            <Text style={styles.counter}>
              {draft.length} / {NOTE_MAX_LENGTH}
            </Text>
            <View style={styles.actions}>
              {note !== null && (
                <Pressable
                  style={styles.ghost}
                  onPress={() => onSave('')}
                  accessibilityRole="button"
                >
                  <Text style={styles.ghostText}>{t('reader.noteDelete')}</Text>
                </Pressable>
              )}
              <Pressable
                style={[styles.primary, !dirty && styles.primaryOff]}
                disabled={!dirty}
                onPress={() => onSave(draft)}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>{t('reader.noteSave')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 24,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: { fontSize: 17, fontWeight: '700', color: c.text },
    input: {
      marginTop: 14,
      minHeight: 150,
      maxHeight: 280,
      fontSize: 15,
      lineHeight: 23,
      color: c.textSoft,
      backgroundColor: c.bg,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 14,
    },
    foot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
    },
    counter: { fontSize: 12, color: c.faint },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    ghost: { paddingHorizontal: 14, paddingVertical: 10 },
    ghostText: { fontSize: 14, color: c.muted, fontWeight: '600' },
    primary: {
      backgroundColor: c.accent,
      borderRadius: 10,
      paddingHorizontal: 22,
      paddingVertical: 11,
    },
    primaryOff: { backgroundColor: c.borderStrong },
    primaryText: { fontSize: 15, fontWeight: '700', color: c.onAccent },
  });
