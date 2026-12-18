import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appName } from '../../lib/brand';
import { getDriver } from '../../lib/db/database';
import { qtPdfLabels, shareQtPdf } from '../../lib/qtPdf';
import { useLocale, useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { useTermsGate } from '../../lib/useTermsGate';
import { hasBanned } from '../../src/domain/wordFilter';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { useColors, useStyles, type Colors } from '../../lib/theme';
import { deleteQtEntry, getQtEntry, saveQtEntry, setQtShared } from '../../src/db/qtRepo';
import { formatDay, formatMonth } from '../../src/domain/clockText';
import { qtShareBrief, qtTextSections } from '../../src/domain/qtText';
import {
  QT_BODY_MAX,
  QT_SECTION_MAX,
  QT_SUMMARY_MAX,
  QT_TITLE_MAX,
  VERSE_REF_MAX,
  isQtDate,
  isQtEmpty,
  normalizeQtFields,
} from '../../src/domain/qt';

/**
 * QT 한 편을 쓰고 고치는 자리 (FR-30).
 *
 * 여섯 칸이다 - 말씀 구절 / 제목 / 요약 / 묵상 / 적용하기 / 기도하기. 교회에서 쓰는 양식
 * 그대로고, **어느 칸도 필수가 아니다**: 제목만 적어 두고 나가도 남는다(src/domain/qt.ts).
 *
 * 하루에 한 편이라 날짜가 곧 주소다 - 같은 날로 다시 들어오면 그 글을 이어 쓴다.
 *
 * 나누기는 저장과 따로 둔다. 쓰는 순간 그룹에 올라가면 "일단 적어 두고 다듬는" 일을 못 한다 -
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
  // 약관에 동의해야 그룹에 나눌 수 있다 (FR-38)
  const terms = useTermsGate();

  // 주소로 들어오는 값이라 믿지 않는다. 읽을 수 없는 날짜면 오늘로 본다
  const qtOn = isQtDate(params.date ?? '') ? (params.date as string) : utcToday();

  const saved = useMemo(() => getQtEntry(getDriver(), userId, qtOn), [userId, qtOn]);
  const [verseRef, setVerseRef] = useState(saved?.verseRef ?? '');
  const [title, setTitle] = useState(saved?.title ?? '');
  const [summary, setSummary] = useState(saved?.summary ?? '');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [question, setQuestion] = useState(saved?.question ?? '');
  const [body, setBody] = useState(saved?.body ?? '');
  const [application, setApplication] = useState(saved?.application ?? '');
  const [prayer, setPrayer] = useState(saved?.prayer ?? '');
  const [sharedGroupId, setSharedGroupId] = useState(saved?.sharedGroupId ?? '');
  const [busy, setBusy] = useState(false);

  const fields = { verseRef, title, summary, question, body, application, prayer };
  // 한 칸이라도 적혔으면 저장할 것이 있다 - 묵상만 보지 않는다
  const canSave = !isQtEmpty(normalizeQtFields(fields)) && !busy;

  const save = useCallback((): boolean => {
    try {
      saveQtEntry(getDriver(), { ...fields, userId, qtOn, now: new Date().toISOString() });
      // 올리지 못해도 글은 이미 기기에 있다 - 동기화 실패로 쓰기를 막지 않는다
      void sync();
      return true;
    } catch (error) {
      console.warn('QT를 저장하지 못했습니다:', error);
      Alert.alert(t('qt.saveFailed'));
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, qtOn, verseRef, title, summary, question, body, application, prayer, sync, t]);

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
      if (!terms.require()) return;
      // 일곱 칸을 모두 본다. 한 칸만 봐서는 거르는 구실을 못 한다 (Apple 1.2)
      if (Object.values(fields).some((value) => hasBanned(String(value ?? '')))) {
        Alert.alert(t('filter.title'), t('filter.body'));
        return;
      }
      const ok = await shareQt(groupId, fields, qtOn);
      if (!ok) {
        Alert.alert(t('qt.shareFailed'));
        return;
      }
      // 올라간 뒤에 적는다 - 실패했는데 나눴다고 적어 두면 화면과 그룹이 어긋난다
      setQtShared(getDriver(), { userId, qtOn, groupId, now: new Date().toISOString() });
      setSharedGroupId(groupId);
      void sync();
      Alert.alert(t('qt.shareDone'));
    } finally {
      setBusy(false);
    }
  };

  /** 요약 공유에 담을 묵상 길이 — 채팅 한 화면에 들어가는 만큼 */
  const BRIEF_MAX = 220;

  /**
   * 앱 밖으로 — 교회 단톡방이나 메모장에 붙여 넣는 길이다.
   *
   * 그룹에 나누기(onShare)와 다른 일이다. 그쪽은 앱 안에 사본이 남고 그룹 사람만 보지만,
   * 이쪽은 앱을 떠난다.
   *
   * **요약을 기본으로 둔다.** 일곱 칸을 이름표째 내보내면 한 편만도 화면을 가득 채워서
   * 단톡방에서는 읽히지 않고, 보내는 사람도 "이렇게 길게 올려도 되나" 하고 망설인다.
   * 전부가 필요한 사람은 전체나 PDF를 고른다 - 셋 다 쓰임이 다르다(채팅 / 메모 / 간직).
   *
   * 묵상이 없어도 된다 - 밖으로 내보내는 것은 그룹에 올리는 것이 아니라서 "읽을 거리가
   * 있어야 한다"는 규칙이 걸리지 않는다. 다만 한 글자도 없으면 보낼 것이 없다.
   */
  const onShareOut = () => {
    const normalized = normalizeQtFields(fields);
    if (isQtEmpty(normalized)) {
      Alert.alert(t('qt.shareOutEmpty'));
      return;
    }
    save();
    const head = formatDay(new Date(`${qtOn}T12:00:00Z`), locale);
    const sign = `\n\n— ${appName(locale)}`;

    const sendBrief = (): void => {
      void Share.share({ message: `${qtShareBrief(normalized, BRIEF_MAX)}${sign}` });
    };
    const sendFull = (): void => {
      const text = qtTextSections(normalized)
        .map((s) => `[${t(s.labelKey)}]\n${s.text}`)
        .join('\n\n');
      void Share.share({ message: `${head}\n\n${text}${sign}` });
    };
    const sendPdf = (): void => {
      setPdfBusy(true);
      void shareQtPdf({
        card: true,
        entries: [
          {
            ...normalized,
            qtOn,
            dayLabel: head,
            monthLabel: formatMonth(qtOn.slice(0, 7), locale),
          },
        ],
        labels: qtPdfLabels(t, locale, head),
        dialogTitle: head,
      })
        .catch(() => Alert.alert(t('qt.exportFailed')))
        .finally(() => setPdfBusy(false));
    };

    Alert.alert(t('qt.shareOut'), t('qt.shareOutBody'), [
      { text: t('qt.shareOutBrief'), onPress: sendBrief },
      { text: t('qt.shareOutFull'), onPress: sendFull },
      { text: t('qt.shareOutPdf'), onPress: sendPdf },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const onShare = () => {
    // 묵상이 있어야 나눈다 - 그룹에 올리는 글은 읽을 거리가 있어야 하고,
    // 서버의 brt_post도 빈 본문을 받지 않는다
    if (body.trim() === '') {
      Alert.alert(t('qt.shareNeedsBody'));
      return;
    }
    if (userId === GUEST) {
      Alert.alert(t('qt.shareSignedOut'));
      return;
    }
    if (groups.length === 0) {
      Alert.alert(t('qt.shareNoGroup'));
      return;
    }
    // 나누려면 글이 서버에 있어야 하는 게 아니라 글 자체가 있어야 한다 - 먼저 저장해 둔다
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

        <Field
          label={t('qt.verseLabel')}
          hint={t('qt.verseHint')}
          value={verseRef}
          onChange={setVerseRef}
          placeholder={t('qt.versePlaceholder')}
          max={VERSE_REF_MAX}
        />
        <Field
          label={t('qt.titleLabel')}
          hint={t('qt.titleHint')}
          value={title}
          onChange={setTitle}
          placeholder={t('qt.titlePlaceholder')}
          max={QT_TITLE_MAX}
        />
        <Field
          label={t('qt.summaryLabel')}
          hint={t('qt.summaryHint')}
          value={summary}
          onChange={setSummary}
          placeholder={t('qt.summaryPlaceholder')}
          max={QT_SUMMARY_MAX}
          minHeight={90}
        />
        {/* 질문이 묵상 앞에 온다 - 본문에 묻고 나서 묵상이 나온다 (src/domain/qt.ts) */}
        <Field
          label={t('qt.questionLabel')}
          hint={t('qt.questionHint')}
          value={question}
          onChange={setQuestion}
          placeholder={t('qt.questionPlaceholder')}
          max={QT_SECTION_MAX}
          minHeight={110}
        />
        <Field
          label={t('qt.bodyLabel')}
          hint={t('qt.bodyHint')}
          value={body}
          onChange={setBody}
          placeholder={t('qt.bodyPlaceholder')}
          max={QT_BODY_MAX}
          minHeight={190}
        />
        <Field
          label={t('qt.applicationLabel')}
          hint={t('qt.applicationHint')}
          value={application}
          onChange={setApplication}
          placeholder={t('qt.applicationPlaceholder')}
          max={QT_SECTION_MAX}
          minHeight={120}
        />
        <Field
          label={t('qt.prayerLabel')}
          hint={t('qt.prayerHint')}
          value={prayer}
          onChange={setPrayer}
          placeholder={t('qt.prayerPlaceholder')}
          max={QT_SECTION_MAX}
          minHeight={120}
        />

        {/*
          단추를 늘 보여 준다. 묵상이 비었을 때 감추면, 다른 칸을 다 쓴 사람이 단추가
          없는 까닭을 알 길이 없다 - 스크롤을 내려도 아무것도 없으니 "나누기가 어디 갔지"가
          된다. 규칙은 숨기지 말고 눌렀을 때 알려준다.
        */}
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

        {/* 앱 밖으로 - 단톡방에 붙여 넣고 싶은 날이 있다. 그룹 나누기와 다른 일이다 */}
        <Pressable
          style={styles.shareOutBtn}
          onPress={onShareOut}
          accessibilityRole="button"
          accessibilityLabel={t('qt.shareOut')}
        >
          {pdfBusy ? (
            <ActivityIndicator size="small" color={c.muted} />
          ) : (
            <Ionicons name="share-outline" size={17} color={c.muted} />
          )}
          <Text style={styles.shareOutText}>{t('qt.shareOut')}</Text>
        </Pressable>

        {saved !== null && (
          <Pressable style={styles.deleteBtn} onPress={onDelete} accessibilityRole="button">
            <Text style={styles.deleteText}>{t('qt.delete')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

interface FieldProps {
  label: string;
  /** 칸 아래 작은 글씨 - 무엇을 적는 자리인지 한 줄로 */
  hint: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  max: number;
  /** 주면 여러 줄 칸이 된다 */
  minHeight?: number;
}

/**
 * 칸 하나. 여섯 번 똑같이 적는 대신 모양을 한 군데 둔다 -
 * 한 칸의 여백이나 테두리를 고치면 여섯 칸이 함께 바뀐다.
 */
function Field({ label, hint, value, onChange, placeholder, max, minHeight }: FieldProps) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const multiline = minHeight !== undefined;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.hint}>{hint}</Text>
      <TextInput
        style={[styles.input, multiline ? { minHeight } : null]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.faint}
        maxLength={max}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={label}
      />
    </View>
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
    content: { padding: 20, paddingBottom: 60 },
    day: { fontSize: 13, color: c.muted, marginBottom: 8 },
    field: { marginTop: 14 },
    label: { fontSize: 14, fontWeight: '700', color: c.textBody },
    hint: { marginTop: 2, marginBottom: 7, fontSize: 12, color: c.muted },
    input: {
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
      marginTop: 22,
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
    shareOutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: 8,
      paddingVertical: 11,
    },
    shareOutText: { fontSize: 14, fontWeight: '600', color: c.muted },
    shareText: { fontSize: 15, fontWeight: '700', color: c.accent },
    deleteBtn: { marginTop: 24, alignItems: 'center', paddingVertical: 12 },
    // 이 앱에는 빨강 토큰이 없다 - 지우기도 accent로 쓴다 (app/account.tsx의 danger와 같다)
    deleteText: { fontSize: 14, color: c.accent },
  });
