import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usingTestAds } from '../lib/ads/adUnits';
import { useT } from '../lib/i18n';
import { manageSubscriptionsUrl, privacyUrl, termsUrl } from '../lib/legalLinks';
import { usePremiumStore } from '../lib/store/premiumStore';
import { PREMIUM_PRODUCTS, type PremiumPlan } from '../src/domain/entitlement';
import { purchaseSection } from '../src/domain/premiumView';
import { useStyles, useColors, type Colors } from '../lib/theme';

/** 가격표에 보여 줄 차례와 설명 — 가격 문자열 자체는 스토어가 준 것만 쓴다 */
const PLAN_ROWS: readonly {
  plan: PremiumPlan;
  productId: string;
  /** 자동 갱신 구독 필수 고지에 쓰는 기간 (Apple 3.1.2) */
  periodKey: string;
  noteKey: string | null;
}[] = [
  {
    plan: 'monthly',
    productId: PREMIUM_PRODUCTS.monthly,
    periodKey: 'premium.periodMonthly',
    noteKey: null,
  },
  {
    plan: 'yearly',
    productId: PREMIUM_PRODUCTS.yearly,
    periodKey: 'premium.periodYearly',
    noteKey: 'premium.planYearlyNote',
  },
  {
    plan: 'lifetime',
    productId: PREMIUM_PRODUCTS.lifetime,
    periodKey: 'premium.periodOnce',
    noteKey: 'premium.planLifetimeNote',
  },
];

const FEATURE_KEYS: readonly string[] = [
  'premium.featAdFree',
  'premium.featVerseUnit',
  'premium.featCustomGoal',
  'premium.featNotes',
  'premium.featWidget',
  'premium.featYearReport',
  'premium.featBookCycles',
  'premium.featGroupCreate',
];

const PLAN_LABELS: Record<PremiumPlan, string> = {
  monthly: 'premium.planMonthly',
  yearly: 'premium.planYearly',
  lifetime: 'premium.planLifetime',
};

/** 어떤 기능을 누르다 왔는지 — 잠금 안내를 맨 위에 한 줄로 보여 준다 */
const REASON_KEYS: Record<string, string> = {
  verseUnit: 'premium.lockedVerseUnit',
  customGoal: 'premium.lockedCustomGoal',
  notes: 'premium.lockedNotes',
  yearReport: 'premium.lockedYearReport',
  bookCycles: 'premium.lockedBookCycles',
  groupCreate: 'premium.lockedGroupCreate',
  qtLookBack: 'premium.lockedQtLookBack',
};

export default function PremiumScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams<{ reason?: string }>();
  const reasonKey = params.reason !== undefined ? REASON_KEYS[params.reason] : undefined;
  const { entitlement, products, busy, error, loadProducts, buy, restore, clearError } =
    usePremiumStore();

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const section = purchaseSection({
    premium: entitlement.premium,
    productCount: products.length,
  });

  const priceOf = (productId: string): string | null =>
    products.find((product) => product.productId === productId)?.priceLabel ?? null;

  const onBuy = async (productId: string): Promise<void> => {
    if (await buy(productId)) router.back();
  };

  const open = (url: string): void => {
    Linking.openURL(url).catch((cause: unknown) => console.warn('링크를 열지 못했습니다:', cause));
  };

  const terms = termsUrl();
  const privacy = privacyUrl();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="close" size={26} color={c.textSoft} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('premium.title')}</Text>
        {reasonKey !== undefined && <Text style={styles.reason}>{t(reasonKey)}</Text>}
        <Text style={styles.sub}>{t('premium.sub')}</Text>

        <View style={styles.features}>
          {FEATURE_KEYS.map((key) => (
            <View key={key} style={styles.feature}>
              <Ionicons name="checkmark-circle" size={20} color={c.accent} />
              <Text style={styles.featureText}>{t(key)}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.footnote}>{t('premium.notVersions')}</Text>

        {section === 'active' ? (
          <View style={styles.activeBox}>
            <Text style={styles.activeTitle}>{t('premium.active')}</Text>
            <Text style={styles.activeSub}>
              {/*
                요금제 없이 프리미엄이면 결제가 아니라 서버가 준 것이다(FR-63). 그것을
                "평생 프리미엄"이라 말하면 사지 않은 사람이 샀다고 믿는다.
              */}
              {entitlement.plan === null
                ? entitlement.expiresAt === null
                  ? t('premium.activeGrant')
                  : t('premium.activeGrantUntil', {
                      date: entitlement.expiresAt.slice(0, 10),
                    })
                : entitlement.expiresAt === null
                  ? t('premium.activeLifetime')
                  : t('premium.activeUntil', {
                      date: entitlement.expiresAt.slice(0, 10),
                    })}
            </Text>
          </View>
        ) : section === 'unavailable' ? (
          // 요금제 줄이 하나도 그려지지 않는 상태 — 작은 각주로 적으면 '구매 복원'만
          // 눈에 남아 그것을 구매 버튼으로 읽는다. 요금제가 놓일 자리에서 분명히 말한다
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>{t('premium.unavailableTitle')}</Text>
            <Text style={styles.noticeSub}>{t('premium.unavailable')}</Text>
          </View>
        ) : (
          <View>
            {PLAN_ROWS.map(({ plan, productId, periodKey, noteKey }) => {
              const price = priceOf(productId);
              if (price === null) return null;
              return (
                <Pressable
                  key={productId}
                  style={styles.plan}
                  disabled={busy}
                  onPress={() => void onBuy(productId)}
                  accessibilityRole="button"
                >
                  <View style={styles.planText}>
                    <Text style={styles.planTitle}>{t(PLAN_LABELS[plan])}</Text>
                    {/* 기간당 가격을 글로 적는다 — 자동 갱신 구독 필수 고지(Apple 3.1.2) */}
                    <Text style={styles.planPeriod}>
                      {t('premium.pricePer', { price, period: t(periodKey) })}
                    </Text>
                    {noteKey !== null && <Text style={styles.planNote}>{t(noteKey)}</Text>}
                  </View>
                  <Text style={styles.planPrice}>{price}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {busy && <ActivityIndicator style={styles.spinner} color={c.accent} />}

        {error !== null && (
          <Pressable onPress={clearError} style={styles.errorBox} accessibilityRole="button">
            {/*
              가게가 준 글자는 그대로, 우리가 적은 것은 열쇠다 — t()는 모르는 열쇠를
              그대로 돌려주므로 둘이 한 줄에서 만난다 (스토어 SDK의 글자는 OS가 옮긴다)
            */}
            <Text style={styles.errorText}>{t(error)}</Text>
          </Pressable>
        )}

        {/* 복원은 예전에 산 사람을 위한 길이다. 쓰임을 먼저 적고 버튼은 링크처럼 둔다 —
            주 버튼처럼 보이면 산 적 없는 사람이 구매 버튼으로 읽는다. 심사 요건이라
            없앨 수는 없다(Apple 3.1.1: 복원 수단 제공) */}
        <Text style={styles.restoreHint}>{t('premium.restoreHint')}</Text>
        <Pressable
          onPress={() => void restore()}
          disabled={busy}
          style={styles.restore}
          accessibilityRole="button"
        >
          <Text style={styles.restoreText}>{t('premium.restore')}</Text>
        </Pressable>

        {/* 자동 갱신·해지 고지와 약관 링크 — 구매 지점에 있어야 한다(Apple 3.1.2) */}
        <Text style={styles.footnote}>{t('premium.renewal')}</Text>
        <View style={styles.links}>
          <Pressable onPress={() => open(manageSubscriptionsUrl())} accessibilityRole="link">
            <Text style={styles.link}>{t('premium.manage')}</Text>
          </Pressable>
          {terms !== null && (
            <Pressable onPress={() => open(terms)} accessibilityRole="link">
              <Text style={styles.link}>{t('premium.terms')}</Text>
            </Pressable>
          )}
          {privacy !== null && (
            <Pressable onPress={() => open(privacy)} accessibilityRole="link">
              <Text style={styles.link}>{t('premium.privacy')}</Text>
            </Pressable>
          )}
        </View>

        {usingTestAds() && <Text style={styles.footnote}>{t('premium.testAds')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'flex-end',
    },
    content: { paddingHorizontal: 20, paddingBottom: 48 },
    title: { fontSize: 26, fontWeight: '700', color: c.text },
    reason: { fontSize: 14, color: c.accent, marginTop: 10, lineHeight: 21 },
    sub: { fontSize: 14, color: c.textBody, marginTop: 8, lineHeight: 21 },
    features: { marginTop: 24, gap: 10 },
    feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    featureText: { fontSize: 15, color: c.textSoft },
    footnote: { fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
    plan: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: c.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginTop: 12,
    },
    planText: { flex: 1 },
    planTitle: { fontSize: 16, fontWeight: '600', color: c.text },
    planPeriod: { fontSize: 13, color: c.textBody, marginTop: 2 },
    planNote: { fontSize: 12, color: c.muted, marginTop: 2 },
    planPrice: { fontSize: 16, fontWeight: '700', color: c.accent },
    activeBox: {
      marginTop: 24,
      backgroundColor: c.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 16,
    },
    activeTitle: { fontSize: 16, fontWeight: '700', color: c.text },
    activeSub: { fontSize: 13, color: c.textBody, marginTop: 4 },
    spinner: { marginTop: 16 },
    errorBox: {
      marginTop: 16,
      backgroundColor: c.accentBg,
      borderRadius: 10,
      padding: 12,
    },
    errorText: { fontSize: 13, color: c.accent },
    noticeBox: {
      marginTop: 24,
      backgroundColor: c.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 16,
    },
    noticeTitle: { fontSize: 16, fontWeight: '700', color: c.text },
    noticeSub: {
      fontSize: 13,
      color: c.textBody,
      marginTop: 4,
      lineHeight: 20,
    },
    restoreHint: {
      fontSize: 12,
      color: c.muted,
      marginTop: 28,
      lineHeight: 18,
      textAlign: 'center',
    },
    restore: { marginTop: 4, alignItems: 'center', paddingVertical: 10 },
    restoreText: {
      fontSize: 14,
      color: c.accent,
      textDecorationLine: 'underline',
    },
    links: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 16 },
    link: { fontSize: 13, color: c.accent, textDecorationLine: 'underline' },
  });
