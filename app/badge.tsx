import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { showCelebrationAd } from '../lib/ads/ads';
import { celebrationOrigin } from '../lib/ads/celebrationOrigin';
import { useLocale, useT } from '../lib/i18n';
import { useShowsAds } from '../lib/store/premiumStore';
import { useReadingStore } from '../lib/store/readingStore';
import { BADGES, badgeText } from '../src/domain/achievements';

export default function BadgeModal() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const newBadge = useReadingStore((s) => s.newBadge);
  const clearBadge = useReadingStore((s) => s.clearBadge);
  const def = BADGES.find((b) => b.key === newBadge);
  // 권한 판정이 끝나기 전에는 광고를 띄우지 않는다 — 기기를 바꾼 프리미엄 사용자가
  // 복원되기 전에 광고를 보는 일이 없게
  const showsAds = useShowsAds();
  // 빠르게 두 번 누르면 close가 같은 틱에 두 번 돌아 전면광고가 겹친다(AdMob 과다 노출)
  const closing = useRef(false);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    clearBadge();
    router.back();
    // 축하를 다 읽고 나간 뒤에 띄운다 — 하루 상한과 쿨다운은 정책 모듈이 지킨다(FR-47).
    // 앱 로드·종료 시점이 아니므로 AdMob 정책에 걸리지 않는다.
    void showCelebrationAd({ placement: celebrationOrigin(), showsAds });
  };

  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <View style={styles.star}>
          <Ionicons name="star" size={34} color="#FFF" />
        </View>
        <Text style={styles.kicker}>{t('badge.kicker')}</Text>
        <Text style={styles.title}>{def ? badgeText(def.name, locale) : t('badge.fallback')}</Text>
        <Text style={styles.desc}>{def ? badgeText(def.desc, locale) : ''}</Text>
        <Pressable style={styles.primary} onPress={close}>
          <Text style={styles.primaryText}>{t('badge.share')}</Text>
        </Pressable>
        <Pressable onPress={close}>
          <Text style={styles.ghost}>{t('badge.keepReading')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,20,20,0.92)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { backgroundColor: '#FAF9F6', borderRadius: 22, padding: 28, alignItems: 'center', alignSelf: 'stretch' },
  star: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#1A1A1A', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  kicker: { fontSize: 11, letterSpacing: 1.5, color: '#B91C1C', fontWeight: '700', textTransform: 'uppercase' },
  title: { fontSize: 26, fontWeight: '700', color: '#111', marginTop: 8 },
  desc: { fontSize: 14, color: '#8A8780', marginTop: 8, textAlign: 'center' },
  primary: { backgroundColor: '#B91C1C', borderRadius: 26, paddingVertical: 15, alignItems: 'center', alignSelf: 'stretch', marginTop: 22 },
  primaryText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  ghost: { color: '#8A8780', fontSize: 14, marginTop: 14 },
});
