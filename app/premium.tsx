import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usingTestAds } from '../lib/ads/adUnits';
import { useT } from '../lib/i18n';
import { manageSubscriptionsUrl, privacyUrl, termsUrl } from '../lib/legalLinks';
import { usePremiumStore } from '../lib/store/premiumStore';
import { PREMIUM_PRODUCTS, type PremiumPlan } from '../src/domain/entitlement';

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
};

export default function PremiumScreen() {
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams<{ reason?: string }>();
  const reasonKey = params.reason !== undefined ? REASON_KEYS[params.reason] : undefined;
  const { entitlement, products, busy, error, loadProducts, buy, restore, clearError } = usePremiumStore();

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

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
          <Ionicons name="close" size={26} color="#222" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('premium.title')}</Text>
        {reasonKey !== undefined && <Text style={styles.reason}>{t(reasonKey)}</Text>}
        <Text style={styles.sub}>{t('premium.sub')}</Text>

        <View style={styles.features}>
          {FEATURE_KEYS.map((key) => (
            <View key={key} style={styles.feature}>
              <Ionicons name="checkmark-circle" size={20} color="#B91C1C" />
              <Text style={styles.featureText}>{t(key)}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.footnote}>{t('premium.notVersions')}</Text>

        {entitlement.premium ? (
          <View style={styles.activeBox}>
            <Text style={styles.activeTitle}>{t('premium.active')}</Text>
            <Text style={styles.activeSub}>
              {entitlement.expiresAt === null
                ? t('premium.activeLifetime')
                : t('premium.activeUntil', { date: entitlement.expiresAt.slice(0, 10) })}
            </Text>
          </View>
        ) : (
          <View>
            {products.length === 0 && <Text style={styles.footnote}>{t('premium.unavailable')}</Text>}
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

        {busy && <ActivityIndicator style={styles.spinner} color="#B91C1C" />}

        {error !== null && (
          <Pressable onPress={clearError} style={styles.errorBox} accessibilityRole="button">
            <Text style={styles.errorText}>{error}</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => void restore()}
          disabled={busy}
          style={styles.restore}
          accessibilityRole="button"
        >
          <Text style={styles.restoreText}>{t('premium.restore')}</Text>
        </Pressable>
        <Text style={styles.footnote}>{t('premium.restoreHint')}</Text>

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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { paddingHorizontal: 16, paddingVertical: 10, alignItems: 'flex-end' },
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  title: { fontSize: 26, fontWeight: '700', color: '#111' },
  reason: { fontSize: 14, color: '#B91C1C', marginTop: 10, lineHeight: 21 },
  sub: { fontSize: 14, color: '#555', marginTop: 8, lineHeight: 21 },
  features: { marginTop: 24, gap: 10 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureText: { fontSize: 15, color: '#222' },
  footnote: { fontSize: 12, color: '#777', marginTop: 12, lineHeight: 18 },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E4DC',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 12,
  },
  planText: { flex: 1 },
  planTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  planPeriod: { fontSize: 13, color: '#555', marginTop: 2 },
  planNote: { fontSize: 12, color: '#777', marginTop: 2 },
  planPrice: { fontSize: 16, fontWeight: '700', color: '#B91C1C' },
  activeBox: {
    marginTop: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E4DC',
    padding: 16,
  },
  activeTitle: { fontSize: 16, fontWeight: '700', color: '#111' },
  activeSub: { fontSize: 13, color: '#555', marginTop: 4 },
  spinner: { marginTop: 16 },
  errorBox: { marginTop: 16, backgroundColor: '#FDECEC', borderRadius: 10, padding: 12 },
  errorText: { fontSize: 13, color: '#B91C1C' },
  restore: { marginTop: 24, alignItems: 'center', paddingVertical: 12 },
  restoreText: { fontSize: 15, fontWeight: '600', color: '#B91C1C' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 16 },
  link: { fontSize: 13, color: '#B91C1C', textDecorationLine: 'underline' },
});
