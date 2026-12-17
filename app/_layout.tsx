import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import BrandSplash from '../components/BrandSplash';
import { initAds } from '../lib/ads/ads';
import { rememberCelebrationOrigin } from '../lib/ads/celebrationOrigin';
import { useT } from '../lib/i18n';
import { configureNotificationHandler } from '../lib/notifications';
import { usePremiumStore } from '../lib/store/premiumStore';
import { useReadingStore } from '../lib/store/readingStore';
import { onboardingRedirect } from '../src/domain/routeGate';
import { useColors, useThemeMode } from '../lib/theme';

// 앱이 열려 있을 때도 리마인더 배너가 보이도록 — 모듈 로드 시 1회
configureNotificationHandler();

// 스플래시를 우리가 내린다. 그러지 않으면 첫 프레임이 그려지는 순간 사라지는데, 그때는
// 아직 저장소를 읽는 중이라 빈 종이색 화면이 한 번 비친 뒤 내용이 뒤늦게 들어온다.
// 읽기가 끝나(ready) 보낼 화면이 정해진 뒤에 내리면 그 깜빡임이 없다.
// 실패해도 앱은 떠야 하므로 삼킨다 — 못 붙잡으면 예전처럼 바로 사라질 뿐이다.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 220, fade: true });

export default function RootLayout() {
  const c = useColors();
  const mode = useThemeMode();
  const router = useRouter();
  const t = useT();
  const segments = useSegments();
  const init = useReadingStore((s) => s.init);
  const ready = useReadingStore((s) => s.ready);
  const onboardingDone = useReadingStore((s) => s.settings.onboardingDone);
  const justCompleted = useReadingStore((s) => s.justCompleted);
  const clearCompleted = useReadingStore((s) => s.clearCompleted);
  const newBadge = useReadingStore((s) => s.newBadge);
  const deviceKicked = useReadingStore((s) => s.deviceKicked);
  const clearDeviceKicked = useReadingStore((s) => s.clearDeviceKicked);
  const newPass = useReadingStore((s) => s.newPass);
  const clearNewPass = useReadingStore((s) => s.clearNewPass);
  const initPremium = usePremiumStore((s) => s.init);
  const showsAds = usePremiumStore((s) => s.ready && !s.entitlement.premium);
  // 네이티브 스플래시를 이어받는 화면. 다 사라지면 트리에서 걷어낸다
  const [brandSplashDone, setBrandSplashDone] = useState(false);
  const finishBrandSplash = useCallback(() => setBrandSplashDone(true), []);

  useEffect(() => {
    init();
  }, [init]);

  // 저장소를 다 읽은 뒤에 스플래시를 내린다
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // 결제 상태를 먼저 읽는다 — 캐시로 즉시 판정하므로 화면이 광고를 깜빡이지 않는다
  useEffect(() => {
    void initPremium();
  }, [initPremium]);

  // 광고 SDK는 무료 사용자일 때만, 그리고 앱 시작을 붙들지 않도록 기다리지 않고 띄운다.
  // 앱 로드 시점 전면광고는 AdMob 정책 위반이라 여기서 광고를 "띄우지는" 않는다(FR-47).
  useEffect(() => {
    if (showsAds) void initAds();
  }, [showsAds]);

  // 어디로 보낼지는 순수 함수가 정한다(src/domain/routeGate.ts) — 계정 화면은 온보딩 중에도 연다
  useEffect(() => {
    const target = onboardingRedirect({
      ready,
      onboardingDone,
      segment: segments[0],
    });
    if (target !== null) router.replace(target);
  }, [ready, onboardingDone, segments, router]);

  // 새 회차가 열리면 트래커의 점이 통째로 비워진다. 말하지 않으면 기록을 잃은 줄 안다 (FR-59)
  useEffect(() => {
    if (newPass === null) return;
    const n = newPass;
    clearNewPass();
    Alert.alert(t('pass.openedTitle', { n }), t('pass.openedBody'));
  }, [newPass, clearNewPass, t]);

  // 다른 기기에서 로그인해 이 기기가 물러났을 때 한 번 알린다 (FR-56).
  // 조용히 로그아웃시키면 사용자는 기록이 사라진 것으로 본다
  useEffect(() => {
    if (deviceKicked === null) return;
    const kind = t(deviceKicked === 'tablet' ? 'device.kindTablet' : 'device.kindPhone');
    clearDeviceKicked();
    Alert.alert(t('device.kickedTitle', { kind }), t('device.kickedBody'));
  }, [deviceKicked, clearDeviceKicked, t]);

  useEffect(() => {
    if (justCompleted) {
      clearCompleted();
      router.push('/completed');
    }
  }, [justCompleted, clearCompleted, router]);

  useEffect(() => {
    if (!newBadge) return;
    // 닫으면 돌아갈 화면을 적어 둔다 — 본문·QT 위에는 전면광고를 띄우지 않는다(FR-47).
    // 조각 전체를 넘긴다: QT는 탭이라 첫 조각이 '(tabs)'다 (lib/ads/celebrationOrigin.ts)
    rememberCelebrationOrigin(segments);
    router.push('/badge');
    // segments는 의도적으로 의존성에서 뺀다 — 화면이 바뀔 때마다 모달을 다시 띄우면 안 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newBadge, router]);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {/* 상태바(시간·와이파이·배터리) 영역은 배경만 보이도록 — 콘텐츠는 SafeAreaView가 그 아래로 밀어냄 */}
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {/* 어두운 테마에서는 시계·배터리도 밝아야 한다 */}
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: c.bg },
          }}
        />
        {/* 첫 프레임부터 깔려 있어야 네이티브 스플래시가 내려갈 때 빈 화면이 비치지 않는다 */}
        {!brandSplashDone && <BrandSplash ready={ready} onDone={finishBrandSplash} />}
      </View>
    </SafeAreaProvider>
  );
}
