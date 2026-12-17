import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  Alert,
  Animated,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Modal } from 'react-native';
import { FallingGlyphs } from '../components/FallingGlyphs';
import { ReadingOrderPicker } from '../components/ReadingOrderPicker';
import { APP_NAME, APP_NAME_EN } from '../lib/brand';
import { bookName, useLocale, useT } from '../lib/i18n';
import { useReduceMotion } from '../lib/useReduceMotion';
import { type Translation } from '../lib/bibleText';
import { usePremiumStore } from '../lib/store/premiumStore';
import { GUEST, useReadingStore } from '../lib/store/readingStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { dateToHhmm, goalToSettings, hhmmToDate } from '../lib/settings';
import { BIBLE_BOOKS } from '../src/data/bibleData';
// goalBooks는 아래 상태 변수와 이름이 겹친다 — 도메인 함수를 scopeBooksOf로 받는다
import {
  GOAL_PRESETS,
  goalBooks as scopeBooksOf,
  goalChapterTotal,
  type GoalScopeKind,
} from '../src/domain/goal';
import { formatTime, weekdayLabels } from '../src/domain/clockText';
import { INVITE_LENGTH, isInviteCode, normalizeInviteCode } from '../src/domain/inviteCode';
import type { ReadingOrder } from '../src/domain/readingOrder';
import { UI_LOCALES, UI_LOCALE_NAMES } from '../src/domain/uiLocale';
import { LAST_OT_ORDER } from '../src/types/bible';
import { useStyles, useColors, type Colors } from '../lib/theme';

const SERIF = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

const DAY_CHOICES = [30, 60, 90, 180, 365];

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function chaptersOf(orders: readonly number[]): number {
  return orders.reduce(
    (sum, order) => sum + (BIBLE_BOOKS.find((b) => b.order === order)?.chapterCount ?? 0),
    0,
  );
}

/**
 * 말 고르기.
 *
 * 첫 화면(step 0)과 첫 설정 단계(step 1) 양쪽에 둔다. 이미 로그인한 사람은 첫 화면을
 * 건너뛰므로(아래 useEffect), 거기에만 두면 말이 틀렸을 때 알아듣지 못하는 말로 쓰인
 * 온보딩을 끝까지 지나야 한다 - 설정에 있는 언어 항목은 온보딩을 끝내야 닿는다.
 */
/**
 * 단계 표시줄. 점만 있던 자리에 뒤로 가기를 함께 둔다.
 *
 * 온보딩은 역본·목표·알림을 잇따라 고르게 하는데, 앞 단계를 잘못 골랐을 때 빠져나갈 길이
 * 없었다. 되돌리려면 끝까지 간 뒤 설정에서 고쳐야 했고, 그 사이에 고른 것이 무엇이었는지는
 * 화면에 더 이상 남아 있지 않다. 처음 쓰는 사람이 가장 많이 잘못 누르는 자리다.
 *
 * 점을 가운데 두기 위해 오른쪽에도 같은 너비를 비워 둔다.
 */
function StepHeader({
  active,
  onBack,
  backLabel,
}: {
  readonly active: number;
  /** 없으면 돌아갈 앞 단계가 없다 (첫 단계, 또는 이미 로그인해 계정 단계를 건너뛴 경우) */
  readonly onBack?: () => void;
  readonly backLabel: string;
}) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  return (
    <View style={styles.stepHead}>
      {onBack === undefined ? (
        <View style={styles.stepHeadPad} />
      ) : (
        <Pressable
          onPress={onBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
        >
          <Ionicons name="chevron-back" size={24} color={c.muted} />
        </Pressable>
      )}
      <View style={styles.dotsRow}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.dot, i === active && styles.dotOn]} />
        ))}
      </View>
      <View style={styles.stepHeadPad} />
    </View>
  );
}

function LanguageRow({
  locale,
  label,
  onPick,
  style,
}: {
  readonly locale: string;
  readonly label: string;
  readonly onPick: (code: 'ko' | 'en') => void;
  readonly style?: object;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.langRow, style]} accessibilityRole="radiogroup">
      {UI_LOCALES.map((code) => {
        const on = locale === code;
        return (
          <Pressable
            key={code}
            style={[styles.lang, on && styles.langOn]}
            onPress={() => onPick(code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${label}: ${UI_LOCALE_NAMES[code]}`}
          >
            <Text style={[styles.langText, on && styles.langTextOn]}>{UI_LOCALE_NAMES[code]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Onboarding() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const canCustomGoal = usePremiumStore((s) => s.can('customGoal'));
  const updateSettings = useReadingStore((s) => s.updateSettings);
  const locale = useLocale();
  const t = useT();
  const days = weekdayLabels(locale);

  const [step, setStep] = useState(0);
  const [translation, setTranslation] = useState<Translation>('KRV');
  const [order, setOrder] = useState<ReadingOrder>('canonical');
  const [customOrder, setCustomOrder] = useState<number[]>([]);
  const [goalKind, setGoalKind] = useState<GoalScopeKind>('whole');
  const [goalPreset, setGoalPreset] = useState<string | null>(null);
  const [goalBooks, setGoalBooks] = useState<number[]>([]);
  const [goalDays, setGoalDays] = useState(365);
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const [reminderOn, setReminderOn] = useState(true);
  const [reminderDays, setReminderDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [reminderTime, setReminderTime] = useState('21:00');
  const [showTimePicker, setShowTimePicker] = useState(false);
  /** 시작 화면: 글자가 다 내려앉았는가 — 버튼은 그때 나타난다 */
  const [artDone, setArtDone] = useState(false);
  const startFade = useRef(new Animated.Value(0)).current;
  /** 제목·영문 표기·구절도 글자와 같은 속도로 번져 나온다 */
  const titleFade = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  const userId = useReadingStore((s) => s.userId);
  // 교회에서 코드를 받아 깐 사람이 많다. 온보딩을 마치고 커뮤니티 탭을 찾아 들어가게 두지 않는다.
  // 게스트에게는 묻지 않는다 - 그룹은 로그인해야 들어갈 수 있어서 넣어도 막다른 길이다
  const [inviteCode, setInviteCode] = useState('');

  const goalDraft = {
    kind: goalKind,
    preset: goalPreset,
    books: goalBooks,
    days: goalDays,
    startedOn: todayISO(),
  };
  const goalTotal = goalChapterTotal(goalDraft, BIBLE_BOOKS);
  // 매 렌더마다 새 배열이면 선택기의 memo가 헛돈다 — 범위가 바뀔 때만 다시 만든다.
  // 고른 권이 0권이면 빈 목록을 넘긴다(그대로 넘기면 전체 66권으로 되돌아간다).
  const goalScopeBooks = useMemo(
    () =>
      goalKind === 'books' && goalBooks.length === 0 ? [] : scopeBooksOf(goalDraft, BIBLE_BOOKS),
    [goalKind, goalPreset, goalBooks], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const goalIncomplete = goalKind === 'books' && goalBooks.length === 0;

  useEffect(() => {
    if (!artDone) return;
    const run = Animated.timing(startFade, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [artDone, startFade]);

  // 제목은 아트와 함께 시작한다. 글자가 떨어지는 동안 천천히 떠올라야 두 움직임이 한 장면이 된다.
  useEffect(() => {
    if (reduceMotion === null) return;
    if (reduceMotion) {
      titleFade.setValue(1);
      return;
    }
    const run = Animated.timing(titleFade, {
      toValue: 1,
      duration: 1400,
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [reduceMotion, titleFade]);

  // 계정을 만들거나 로그인한 사용자는 계정 화면이 닫히는 대로 다음 단계로 넘어간다.
  // 역본·목표·알림은 기기에만 있는 설정이라, 계정이 생겼어도 한 번은 골라야 한다.
  useEffect(() => {
    if (step === 0 && userId !== GUEST) setStep(1);
  }, [step, userId]);

  /*
    안드로이드의 뒤로 가기는 단계 안에서 돈다. 그대로 두면 한 번 눌렀을 때 온보딩을 통째로
    벗어나, 거기까지 고른 역본·목표가 사라진다. 그 버튼이 그 기기에서는 '이전'이다.
  */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // 첫 단계, 그리고 이미 로그인해 계정 단계를 건너뛴 경우에는 돌아갈 앞 단계가 없다
      if (step <= 0 || (step === 1 && userId !== GUEST)) return false;
      setStep((s) => s - 1);
      return true;
    });
    return () => sub.remove();
  }, [step, userId]);

  /** 무료 시작 — 계정을 먼저 만든다(전화번호). 키가 없는 빌드에서는 게스트로 진행한다 */
  const startFree = (): void => {
    if (!isSupabaseConfigured) {
      setStep(1);
      return;
    }
    router.push({ pathname: '/auth', params: { intent: 'start' } });
  };

  const finish = async () => {
    try {
      await updateSettings({
        onboardingDone: true,
        translation,
        order,
        customOrder,
        reminderOn,
        reminderTime,
        reminderDays,
        ...goalToSettings(goalDraft),
      });
      router.replace('/');
      // 코드를 넣었으면 참여 화면으로 이어 준다. 닉네임은 거기서 고른다 - 남들에게 보이는
      // 이름이라 제 화면에서 고르는 편이 낫고, 칸을 두 곳에 두지 않아도 된다
      if (isInviteCode(inviteCode)) {
        router.push({ pathname: '/group/join', params: { code: inviteCode } });
      }
    } catch {
      // 알림 예약까지 포함된 저장이라 실패할 수 있다. 조용히 멈추면 버튼이 죽은 것처럼 보인다.
      Alert.alert(t('onb.saveFailed'));
    }
  };

  const toggleBook = (bookOrder: number) =>
    setGoalBooks((cur) =>
      cur.includes(bookOrder)
        ? cur.filter((o) => o !== bookOrder)
        : [...cur, bookOrder].sort((a, b) => a - b),
    );

  const toggleDay = (d: number) =>
    setReminderDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  // ── Step 0: Start ──
  if (step === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <Animated.View style={[styles.startTop, { opacity: titleFade }]}>
          <Text style={styles.brand}>{APP_NAME}</Text>
          <Text style={styles.brandEn}>{APP_NAME_EN}</Text>
          <Text style={styles.verse}>In the beginning</Text>
        </Animated.View>
        <FallingGlyphs style={styles.artBox} onSettled={() => setArtDone(true)} />
        {/*
          버튼은 글자가 다 내려앉은 뒤에 번져 나온다. 자리를 비워 두지 않고 투명도만 바꾸는
          이유: 나중에 끼워 넣으면 아트 높이가 그만큼 줄어들어 화면이 한 번 덜컥인다.
        */}
        <Animated.View
          style={[styles.footer, { opacity: startFade }]}
          pointerEvents={artDone ? 'auto' : 'none'}
        >
          <Pressable style={styles.primary} onPress={startFree} accessibilityRole="button">
            <Text style={styles.primaryText}>{t('onb.startFree')}</Text>
          </Pressable>
          {/*
            버튼을 하나 더 두면 첫 화면이 버튼 밭이 된다. 대신 눌리는 것은 낱말 하나뿐임을
            색과 밑줄로 말한다 - 안내는 흐린 글, "로그인"만 붉고 밑줄. 보조기술에는 줄
            전체가 하나의 버튼으로 들린다.
          */}
          <Pressable
            style={styles.signInRow}
            onPress={() => router.push('/auth')}
            accessibilityRole="button"
            accessibilityLabel={`${t('onb.haveAccount')} · ${t('auth.signIn')}`}
          >
            <Text style={styles.signInHint}>
              {t('onb.haveAccount')} · <Text style={styles.signInLink}>{t('auth.signIn')}</Text>
            </Text>
          </Pressable>
          {/*
            처음 켠 사람에게 말부터 묻는다. 기기의 말을 미리 골라 두었으므로 대개는 손댈 일이
            없고, 틀렸을 때 **첫 화면에서** 바로잡을 수 있다 — 뒤로 미루면 알아듣지 못하는 말로
            쓰인 화면을 지나야 한다. 고른 즉시 저장한다(설정에서 언제든 다시 바꾼다).
          */}
          <LanguageRow
            locale={locale}
            label={t('onb.language')}
            onPick={(code) => void updateSettings({ locale: code })}
          />
        </Animated.View>
      </SafeAreaView>
    );
  }

  // ── Step 1: Translation ──
  if (step === 1) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.body}>
          <LanguageRow
            locale={locale}
            label={t('onb.language')}
            onPick={(code) => void updateSettings({ locale: code })}
            style={styles.langRowTop}
          />
          {/*
            이미 로그인한 사람에게는 앞 단계가 없다 - 계정 단계로 돌아가 봐야 위의 효과가
            곧바로 이 단계로 되돌려 보낸다
          */}
          <StepHeader
            active={0}
            backLabel={t('onb.back')}
            onBack={userId === GUEST ? () => setStep(0) : undefined}
          />
          <Text style={styles.kicker}>{APP_NAME}</Text>
          <Text style={styles.h1}>{t('onb.beforeStart')}</Text>
          <Text style={styles.sub}>{t('onb.chooseTranslation')}</Text>

          <Pressable
            style={[styles.option, translation === 'KRV' && styles.optionOn]}
            onPress={() => setTranslation('KRV')}
          >
            <View style={styles.optText}>
              <Text style={styles.optTitle}>{t('onb.krv')}</Text>
              <Text style={styles.optSub}>{t('onb.krvMeta')}</Text>
            </View>
            <View style={translation === 'KRV' ? styles.radioOn : styles.radioOff} />
          </Pressable>
          <Pressable
            style={[styles.option, translation === 'WEB' && styles.optionOn]}
            onPress={() => setTranslation('WEB')}
          >
            <View style={styles.optText}>
              <Text style={styles.optTitle}>WEB (English)</Text>
              <Text style={styles.optSub}>{t('onb.webMeta')}</Text>
            </View>
            <View style={translation === 'WEB' ? styles.radioOn : styles.radioOff} />
          </Pressable>

          {translation === 'WEB' ? (
            <>
              <Text style={styles.quote}>
                “Your word is a lamp to my feet, and a light for my path.”
              </Text>
              <Text style={styles.quoteRef}>PSALM 119:105 · WEB</Text>
            </>
          ) : (
            <>
              <Text style={styles.quote}>{t('onb.quote')}</Text>
              <Text style={styles.quoteRef}>{t('onb.quoteRef')}</Text>
            </>
          )}
        </ScrollView>
        <View style={styles.footer}>
          <Pressable style={styles.primary} onPress={() => setStep(2)}>
            <Text style={styles.primaryText}>{t('onb.continue')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ── Step 2: Goal ──
  if (step === 2) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.body}>
          <StepHeader active={1} backLabel={t('onb.back')} onBack={() => setStep(1)} />
          <Text style={styles.h1}>{t('goal.title')}</Text>
          <Text style={styles.sub}>{t('goal.sub')}</Text>

          <Pressable
            style={[styles.option, goalKind === 'whole' && styles.optionOn]}
            onPress={() => {
              setGoalKind('whole');
              setGoalPreset(null);
            }}
          >
            <View style={styles.optText}>
              <Text style={styles.optTitle}>{t('goal.whole')}</Text>
              <Text style={styles.optSub}>{t('goal.wholeMeta')}</Text>
            </View>
            <View style={goalKind === 'whole' ? styles.radioOn : styles.radioOff} />
          </Pressable>

          {GOAL_PRESETS.map((preset) => {
            const on = goalKind === 'preset' && goalPreset === preset.id;
            return (
              <Pressable
                key={preset.id}
                style={[styles.option, on && styles.optionOn]}
                onPress={() => {
                  setGoalKind('preset');
                  setGoalPreset(preset.id);
                }}
              >
                <View style={styles.optText}>
                  <Text style={styles.optTitle}>
                    {t('goal.presetName', {
                      name: locale === 'en' ? preset.nameEn : preset.nameKo,
                    })}
                  </Text>
                  <Text style={styles.optSub}>
                    {t('goal.scopeMeta', {
                      books: preset.orders.length,
                      chapters: chaptersOf(preset.orders),
                    })}
                  </Text>
                </View>
                <View style={on ? styles.radioOn : styles.radioOff} />
              </Pressable>
            );
          })}

          <Pressable
            style={[styles.option, goalKind === 'books' && styles.optionOn]}
            onPress={() => {
              // 맞춤 통독 계획은 프리미엄이다(FR-24·49). 온보딩에서도 같이 막는다 —
              // 여기만 열려 있으면 신규 사용자가 영구히 무료로 쓰게 된다.
              if (!canCustomGoal) {
                router.push({
                  pathname: '/premium',
                  params: { reason: 'customGoal' },
                });
                return;
              }
              setGoalKind('books');
              setGoalPreset(null);
              setBookPickerOpen(true);
            }}
          >
            <View style={styles.optText}>
              <Text style={styles.optTitle}>
                {t('goal.pick')}
                {canCustomGoal ? '' : t('onb.premiumSuffix')}
              </Text>
              <Text style={styles.optSub}>
                {goalBooks.length > 0
                  ? t('goal.pickCount', { n: goalBooks.length })
                  : t('goal.pickEmpty')}
              </Text>
            </View>
            <View style={goalKind === 'books' ? styles.radioOn : styles.radioOff} />
          </Pressable>

          <Text style={styles.kicker2}>{t('goal.period')}</Text>
          <View style={styles.chips}>
            {DAY_CHOICES.map((d) => {
              const on = goalDays === d;
              return (
                <Pressable
                  key={d}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => setGoalDays(d)}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {t('goal.days', { n: d })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {goalIncomplete ? (
            <Text style={styles.warn}>{t('onb.pickWarn')}</Text>
          ) : (
            <Text style={styles.orderDesc}>
              {t('onb.pace', {
                total: goalTotal,
                perDay: Math.ceil(goalTotal / Math.max(1, goalDays)),
              })}
            </Text>
          )}

          <Text style={styles.kicker2}>{t('goal.order')}</Text>
          <ReadingOrderPicker
            value={order}
            onChange={setOrder}
            scopeBooks={goalScopeBooks}
            customOrder={customOrder}
            onCustomOrderChange={setCustomOrder}
            locale={locale}
          />
        </ScrollView>

        <Modal
          visible={bookPickerOpen}
          animationType="slide"
          onRequestClose={() => setBookPickerOpen(false)}
        >
          <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
            <View style={styles.pickerHead}>
              <Text style={styles.pickerTitle}>{t('goal.pickTitle', { n: goalBooks.length })}</Text>
              <Pressable onPress={() => setBookPickerOpen(false)} hitSlop={10}>
                <Text style={styles.pickerClose}>{t('onb.pickDone')}</Text>
              </Pressable>
            </View>
            <View style={styles.shortcuts}>
              <Pressable
                style={styles.shortcut}
                onPress={() =>
                  setGoalBooks(Array.from({ length: LAST_OT_ORDER }, (_v, i) => i + 1))
                }
              >
                <Text style={styles.shortcutText}>{t('goal.otAll')}</Text>
              </Pressable>
              <Pressable
                style={styles.shortcut}
                onPress={() =>
                  setGoalBooks(
                    Array.from({ length: 66 - LAST_OT_ORDER }, (_v, i) => LAST_OT_ORDER + 1 + i),
                  )
                }
              >
                <Text style={styles.shortcutText}>{t('goal.ntAll')}</Text>
              </Pressable>
              <Pressable style={styles.shortcut} onPress={() => setGoalBooks([])}>
                <Text style={styles.shortcutText}>{t('goal.clear')}</Text>
              </Pressable>
            </View>
            <ScrollView>
              {BIBLE_BOOKS.map((b) => {
                const on = goalBooks.includes(b.order);
                return (
                  <Pressable
                    key={b.order}
                    style={styles.bookRow}
                    onPress={() => toggleBook(b.order)}
                  >
                    <Text style={[styles.bookRowName, on && styles.bookRowNameOn]}>
                      {on ? '\u2713 ' : ''}
                      {bookName(b, locale)}
                    </Text>
                    <Text style={styles.bookRowMeta}>
                      {t('goal.chapters', { n: b.chapterCount })}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </SafeAreaView>
        </Modal>
        <View style={styles.footer}>
          <Pressable
            style={[styles.primary, goalIncomplete && styles.primaryDisabled]}
            disabled={goalIncomplete}
            onPress={() => setStep(3)}
          >
            <Text style={styles.primaryText}>{t('onb.continue')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ── Step 3: Reminder ──
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body}>
        <StepHeader active={2} backLabel={t('onb.back')} onBack={() => setStep(2)} />
        <Text style={styles.h1}>{t('onb.streakTitle')}</Text>
        <Text style={styles.sub}>{t('onb.streakSub')}</Text>

        <View style={styles.option}>
          <Text style={styles.optTitle}>{t('onb.dailyReminder')}</Text>
          <Switch value={reminderOn} onValueChange={setReminderOn} trackColor={{ true: c.text }} />
        </View>
        <Pressable
          style={[styles.option, !reminderOn && styles.optionDisabled]}
          disabled={!reminderOn}
          onPress={() => setShowTimePicker(true)}
        >
          <View style={styles.optText}>
            <Text style={[styles.optSub, !reminderOn && styles.disabled]}>
              {t('onb.reminderTime')}
            </Text>
            <Text style={[styles.optTitle, !reminderOn && styles.disabled]}>
              {formatTime(reminderTime, locale)}
            </Text>
          </View>
          <Text style={styles.editHint}>{t('onb.change')}</Text>
        </Pressable>
        {showTimePicker && (
          <View style={styles.pickerWrap}>
            <DateTimePicker
              value={hhmmToDate(reminderTime)}
              mode="time"
              is24Hour={false}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              themeVariant="light"
              textColor={c.textSoft}
              onChange={(_e, d) => {
                setShowTimePicker(Platform.OS === 'ios');
                if (d) setReminderTime(dateToHhmm(d));
              }}
            />
          </View>
        )}

        <Text style={styles.kicker2}>{t('onb.repeat')}</Text>
        <View style={styles.daysRow}>
          {days.map((d, i) => {
            const on = reminderDays.includes(i);
            return (
              <Pressable
                key={i}
                style={[styles.dayCircle, on && styles.dayCircleOn]}
                onPress={() => toggleDay(i)}
                disabled={!reminderOn}
              >
                <Text style={[styles.dayText, on && styles.dayTextOn]}>{d}</Text>
              </Pressable>
            );
          })}
        </View>

        {userId !== GUEST && (
          <View style={styles.inviteBox}>
            <Text style={styles.inviteLabel}>{t('onb.inviteLabel')}</Text>
            <Text style={styles.inviteSub}>{t('onb.inviteSub')}</Text>
            <TextInput
              style={styles.inviteInput}
              placeholder={t('comm.codePlaceholder')}
              placeholderTextColor={c.faint}
              value={inviteCode}
              onChangeText={(text) => setInviteCode(normalizeInviteCode(text))}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={INVITE_LENGTH}
              accessibilityLabel={t('onb.inviteLabel')}
            />
          </View>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable style={styles.primary} onPress={finish}>
          <Text style={styles.primaryText}>
            {isInviteCode(inviteCode) ? t('onb.startAndJoin') : t('onb.startReading')}
          </Text>
        </Pressable>
        <Pressable onPress={finish} accessibilityRole="button">
          <Text style={styles.ghost}>{t('onb.later')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    inviteBox: { marginTop: 28, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 20 },
    inviteLabel: { fontSize: 14, fontWeight: '600', color: c.textSoft },
    inviteSub: { fontSize: 13, color: c.muted, marginTop: 6, lineHeight: 19 },
    inviteInput: {
      marginTop: 12,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 18,
      letterSpacing: 4,
      color: c.text,
      backgroundColor: c.surface,
    },
    body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
    footer: {
      paddingHorizontal: 24,
      paddingBottom: 16,
      paddingTop: 8,
      gap: 12,
      alignItems: 'center',
    },
    stepHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 18,
    },
    stepHeadPad: { width: 24 },
    dotsRow: { flexDirection: 'row', gap: 6 },
    dot: {
      width: 18,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.borderStrong,
    },
    dotOn: { backgroundColor: c.text, width: 26 },
    kicker: {
      fontSize: 11,
      letterSpacing: 1.5,
      color: c.muted,
      marginBottom: 8,
    },
    // 알약 두 개는 버튼 두 개로 읽힌다. 한 덩어리 안에서 고른 쪽만 떠오르게 해 '설정'으로
    // 보이게 한다. 고르지 않은 쪽 글자도 #55524C까지 올린다 - 바탕이 흰색이 아니라
    // #EFEDE7이라 흐린 회색은 대비가 3.1:1까지 떨어진다
    langRow: {
      flexDirection: 'row',
      backgroundColor: c.border,
      borderRadius: 999,
      padding: 3,
      marginTop: 4,
    },
    lang: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999 },
    langOn: { backgroundColor: c.surface },
    // 설정 단계에서는 본문 위 오른쪽에 조용히 둔다 - 고를 것은 아래 본문이지 말이 아니다
    langRowTop: { alignSelf: 'flex-end', marginTop: 0, marginBottom: 12 },
    langText: { fontSize: 13, color: c.textBody, fontWeight: '600' },
    langTextOn: { color: c.text, fontWeight: '700' },
    kicker2: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
      color: c.muted,
      textTransform: 'uppercase',
      marginTop: 24,
      marginBottom: 10,
    },
    h1: { fontSize: 32, fontWeight: '700', color: c.text, lineHeight: 38 },
    sub: { fontSize: 14, color: c.muted, marginTop: 8, marginBottom: 20 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: c.border,
      padding: 16,
      marginBottom: 10,
    },
    optionOn: { borderColor: c.text },
    optionDisabled: { opacity: 0.5 },
    optText: { flex: 1 },
    optTitle: { fontSize: 16, fontWeight: '600', color: c.text },
    optSub: { fontSize: 13, color: c.muted, marginTop: 2 },
    disabled: { color: c.faint },
    editHint: { fontSize: 13, color: c.accent, fontWeight: '600' },
    pickerWrap: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      marginBottom: 10,
    },
    radioOn: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: c.text,
    },
    radioOff: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: c.borderStrong,
    },
    quote: {
      fontSize: 16,
      fontStyle: 'italic',
      color: c.textBody,
      marginTop: 28,
      lineHeight: 24,
    },
    quoteRef: { fontSize: 11, letterSpacing: 1, color: c.muted, marginTop: 8 },
    shortcuts: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    shortcut: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    shortcutText: { fontSize: 13, fontWeight: '600', color: c.textBody },
    warn: { fontSize: 12, color: c.accent, marginTop: 10 },
    orderDesc: { fontSize: 13, color: c.muted, marginTop: 10, lineHeight: 19 },
    pickerHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    pickerTitle: { fontSize: 17, fontWeight: '700', color: c.text },
    pickerClose: { fontSize: 15, color: c.accent, fontWeight: '600' },
    bookRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: c.bg,
    },
    bookRowName: { fontSize: 16, color: c.textSoft },
    bookRowNameOn: { color: c.accent, fontWeight: '600' },
    bookRowMeta: { fontSize: 13, color: c.faint },
    chips: { flexDirection: 'row', gap: 8 },
    chip: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
    },
    chipOn: { backgroundColor: c.text },
    chipText: { fontSize: 13, fontWeight: '600', color: c.muted },
    chipTextOn: { color: c.onAccent },
    daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
    dayCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1.5,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircleOn: { backgroundColor: c.text, borderColor: c.text },
    dayText: { fontSize: 13, color: c.muted },
    dayTextOn: { color: c.onAccent, fontWeight: '600' },
    brand: { fontSize: 12, letterSpacing: 2, color: c.muted },
    brandEn: {
      fontSize: 10,
      letterSpacing: 1.6,
      color: c.faint,
      textTransform: 'uppercase',
      marginTop: 5,
    },
    verse: {
      fontSize: 22,
      fontStyle: 'italic',
      fontFamily: SERIF,
      color: c.textSoft,
      marginTop: 16,
    },
    startTop: { alignItems: 'center', paddingTop: 40 },
    artBox: {
      flex: 1,
      alignSelf: 'stretch',
      marginHorizontal: 40,
      marginTop: 28,
      marginBottom: 36,
      position: 'relative',
    },
    primary: {
      backgroundColor: c.accent,
      borderRadius: 28,
      paddingVertical: 16,
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    primaryDisabled: { opacity: 0.4 },
    primaryText: { color: c.onAccent, fontSize: 16, fontWeight: '700' },
    // #8A8780은 종이색 위에서 대비가 3.4:1이라 본문 기준(4.5:1)에 못 미쳤다. 세로 여백은
    // 손가락이 닿을 자리(44pt)를 만든다 - 글자 높이만 한 과녁은 누르기 어렵다
    ghost: {
      color: c.textBody,
      fontSize: 14,
      paddingVertical: 12,
      paddingHorizontal: 20,
    },
    // 줄 전체가 과녁이다(44pt). 안내는 읽히기만 하면 되고, 붉은 밑줄이 눌리는 자리를 말한다
    signInRow: { paddingVertical: 12, paddingHorizontal: 20 },
    signInHint: { color: c.textBody, fontSize: 14 },
    signInLink: {
      color: c.accent,
      fontSize: 14,
      fontWeight: '700',
      textDecorationLine: 'underline',
    },
  });
