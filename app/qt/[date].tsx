import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDriver } from '../../lib/db/database';
import { useLocale, useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../../lib/theme';
import { deleteQtEntry, getQtEntry, saveQtEntry, setQtShared } from '../../src/db/qtRepo';
import { formatDay } from '../../src/domain/clockText';
import { QT_BODY_MAX, VERSE_REF_MAX, isQtDate } from '../../src/domain/qt';

/**
 * QT 한 편을 쓰고 고치는 자리 (FR-30).
 *
 * 하루에 한 편이라 날짜가 곧 주소다 — 같은 날로 다시 들어오면 그 글을 이어 쓴다.
 *
 * 나누기는 저장과 따로 둔다. 쓰는 순간 그룹에 올라가면 "일단 적어 두고 다듬는" 일을 못 한다 —
 * 혼자 쓰는 것이 먼저라는 결정(계획 2.56)이 화면에서도 그대로 보여야 한다.
 */
export default function QtEditScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const params = useLocalSearchParams<{ date?: string }>();
  const userId = useReadingStore((s) => s.userId);
  const sync = useReadingStore((s) => s.sync);
  const groups = useCommunityStore((s) => s.groups);
  const shareQt = useCommunityStore((s) => s.shareQt);

  // 주소로 들어오는 값이라 믿지 않는다. 읽을 수 없는 날짜면 오늘로 본다
  const qtOn = isQtDate(params.date ?? '') ? (params.date as string) : utcToday();

  const saved = useMemo(() => getQtEntry(getDriver(), userId, qtOn), [userId, qtOn]);
  const [verseRef, setVerseRef] = useState(saved?.verseRef ?? '');
  const [body, setBody] = useState(saved?.body ?? '');
  const [sharedGroupId, setSharedGroupId] = useState(saved?.sharedGroupId ?? '');
  const [busy, setBusy] = useState(false);

  const canSave = body.trim().length > 0 && !busy;

  const save = useCallback((): boolean => {
    try {
      saveQtEntry(getDriver(), { userId, qtOn, verseRef, body, now: new Date().toISOString() });
      // 올리지 못해도 글은 이미 기기에 있다 — 동기화 실패로 쓰기를 막지 않는다
      void sync();
      return true;
    } catch (error) {
      console.warn('QT를 저장하지 못했습니다:', error);
      Alert.alert(t('qt.saveFailed'));
      return false;
    }
  }, [userId, qtOn, verseRef, body, sync, t]);

  const onSave = () => {
    if (!canSave) return;
    if (save()) router.back();
  };

  const onDelete = () => {
    Alert.alert(t('qt.deleteTitle'), t('qt.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('qt.delete'),
        style: 'destructive',
        onPress: () => {
          try {
            deleteQtEntry(getDriver(), { userId, qtOn, now: new Date().toISOString() });
            void sync();
            router.back();
          } catch (error) {
            console.warn('QT를 지우지 못했습니다:', error);
            Alert.alert(t('qt.saveFailed'));
          }
        },
      },
    ]);
  };

  const shareTo = async (groupId: string): Promise<void> => {
    setBusy(true);
    try {
      const ok = await shareQt(groupId, body, verseRef, qtOn);
      if (!ok) {
        Alert.alert(t('qt.shareFailed'));
        return;
      }
      // 올라간 뒤에 적는다 — 실패했는데 나눴다고 적어 두면 화면과 그룹이 어긋난다
      setQtShared(getDriver(), { userId, qtOn, groupId, now: new Date().toISOString() });
      setSharedGroupId(groupId);
      void sync();
      Alert.alert(t('qt.shareDone'));
    } finally {
      setBusy(false);
    }
  };

  const onShare = () => {
    if (userId === GUEST) {
      Alert.alert(t('qt.shareSignedOut'));
      return;
    }
    if (groups.length === 0) {
      Alert.alert(t('qt.shareNoGroup'));
      return;
    }
    // 나누려면 글이 서버에 있어야 하는 게 아니라 글 자체가 있어야 한다 — 먼저 저장해 둔다
    if (!save()) return;
    Alert.alert(t('qt.shareTitle'), t('qt.shareBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      ...groups.map((g) => ({ text: g.name, onPress: () => void shareTo(g.id) })),
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t(saved === null ? 'qt.newTitle' : 'qt.editTitle')}</Text>
        <Pressable
          onPress={onSave}
          hitSlop={10}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
        >
          <Text style={[styles.save, !canSave && styles.saveOff]}>{t('qt.save')}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.day}>{formatDay(new Date(`${qtOn}T12:00:00Z`), locale)}</Text>

        <Text style={styles.label}>{t('qt.verseLabel')}</Text>
        <TextInput
          style={styles.verse}
          value={verseRef}
          onChangeText={setVerseRef}
          placeholder={t('qt.versePlaceholder')}
          placeholderTextColor={c.faint}
          maxLength={VERSE_REF_MAX}
          accessibilityLabel={t('qt.verseLabel')}
        />

        <Text style={styles.label}>{t('qt.bodyLabel')}</Text>
        <TextInput
          style={styles.body}
          value={body}
          onChangeText={setBody}
          placeholder={t('qt.bodyPlaceholder')}
          placeholderTextColor={c.faint}
          maxLength={QT_BODY_MAX}
          multiline
          textAlignVertical="top"
          accessibilityLabel={t('qt.bodyLabel')}
        />

        {/* 나누기는 글이 있어야 보인다 — 빈 글을 나눌 수는 없다 */}
        {body.trim().length > 0 && (
          <Pressable
            style={styles.shareBtn}
            onPress={onShare}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
          >
            {busy ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Ionicons
                name={sharedGroupId === '' ? 'people-outline' : 'checkmark-circle-outline'}
                size={18}
                color={c.accent}
              />
            )}
            <Text style={styles.shareText}>
              {t(sharedGroupId === '' ? 'qt.share' : 'qt.alreadyShared')}
            </Text>
          </Pressable>
        )}

        {saved !== null && (
          <Pressable style={styles.deleteBtn} onPress={onDelete} accessibilityRole="button">
            <Text style={styles.deleteText}>{t('qt.delete')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 4,
    },
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    save: { fontSize: 15, fontWeight: '700', color: c.accent },
    saveOff: { color: c.dim },
    content: { padding: 20, paddingBottom: 60, gap: 8 },
    day: { fontSize: 13, color: c.muted, marginBottom: 4 },
    label: { marginTop: 8, fontSize: 13, fontWeight: '700', color: c.textBody },
    verse: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 10,
      backgroundColor: c.surface,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      color: c.text,
    },
    body: {
      minHeight: 220,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 10,
      backgroundColor: c.surface,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      lineHeight: 23,
      color: c.text,
    },
    shareBtn: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingVertical: 13,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    shareText: { fontSize: 15, fontWeight: '700', color: c.accent },
    deleteBtn: { marginTop: 24, alignItems: 'center', paddingVertical: 12 },
    // 이 앱에는 빨강 토큰이 없다 — 지우기도 accent로 쓴다 (app/account.tsx의 danger와 같다)
    deleteText: { fontSize: 14, color: c.accent },
  });
