import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
  useNativeAd,
} from 'react-native-google-mobile-ads';
import { adUnitId } from '../lib/ads/adUnits';
import { useT } from '../lib/i18n';
import { useStyles, type Colors } from '../lib/theme';

/**
 * 네이티브 광고 한 장. 광고 SDK를 **정적으로** import하는 유일한 컴포넌트다 —
 * 훅(useNativeAd)은 지연 로딩할 수 없기 때문이다. 그래서 이 파일을 불러오는 쪽
 * (NativeAdSlot)이 SDK가 있는지 먼저 확인한다.
 *
 * 광고임을 분명히 적는다("광고" 배지) — 말씀 콘텐츠와 섞이지 않게 하는 것이
 * 교회 앱에서는 정책 요건보다 먼저 신뢰 요건이다.
 * 불러오지 못하면(오프라인·노필) 자리를 비워 둔다. 빈 상자를 남기지 않는다.
 */
export default function NativeAdCard() {
  const styles = useStyles(makeStyles);
  const t = useT();
  // adUnitId가 null이면(운영 빌드에 설정 없음) 요청 자체를 보내지 않고 idle로 머문다
  const { status, nativeAd } = useNativeAd({ adUnitId: adUnitId('native') });

  if (status !== 'loaded' || nativeAd === null) return null;

  return (
    <NativeAdView nativeAd={nativeAd} style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.badge}>{t('ads.label')}</Text>
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text style={styles.headline} numberOfLines={1} />
        </NativeAsset>
      </View>
      <NativeMediaView style={styles.media} />
      <NativeAsset assetType={NativeAssetType.BODY}>
        <Text style={styles.body} numberOfLines={2} />
      </NativeAsset>
      <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
        <Text style={styles.cta} />
      </NativeAsset>
    </NativeAdView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 14,
      marginTop: 20,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    badge: {
      fontSize: 10,
      fontWeight: '700',
      color: c.muted,
      borderWidth: 1,
      borderColor: c.borderStrong,
      borderRadius: 4,
      paddingHorizontal: 4,
      paddingVertical: 1,
    },
    headline: { flex: 1, fontSize: 14, fontWeight: '600', color: c.textSoft },
    media: { height: 140, marginTop: 10, borderRadius: 8 },
    body: { fontSize: 13, color: c.textBody, marginTop: 8, lineHeight: 19 },
    cta: { fontSize: 14, fontWeight: '700', color: c.accent, marginTop: 10 },
  });
