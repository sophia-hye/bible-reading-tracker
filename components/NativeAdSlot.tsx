import React from 'react';
import { ADS_NATIVE_MODULE } from '../lib/ads/nativeModuleName';
import { hasTurboModule } from '../lib/native/available';
import { usePremiumStore } from '../lib/store/premiumStore';
import { canShowNative, type AdPlacement } from '../src/domain/adPolicy';
import { gateLoad } from '../src/domain/nativeGate';

/**
 * 광고 카드를 불러온다. 네이티브 모듈이 없으면(Expo Go) null — 광고만 빠지고
 * 화면은 그대로 뜬다. 모듈 수준에서 한 번만 시도하고 결과를 재사용한다.
 *
 * SDK가 실려 있는지 **먼저 묻고** 그때만 require한다. 없는 채로 require하면 광고 SDK가
 * 모듈 수준에서 getEnforcing으로 던지고, Metro가 그것을 치명 오류로 먼저 보고해
 * 개발 중에 빨간 화면이 뜬다 — try/catch로는 막을 수 없다(src/domain/nativeGate.ts).
 */
/** 불러오기 실패 경고에 적는 이름 — 사용자 화면이 아니라 개발자 로그로 간다 */
const AD_LABEL = 'native ad';

function loadCard(): React.ComponentType | null {
  return gateLoad<React.ComponentType>({
    available: hasTurboModule(ADS_NATIVE_MODULE),
    label: AD_LABEL,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    load: () => (require('./NativeAdCard') as { default: React.ComponentType }).default,
    warn: console.warn,
  });
}

const NativeAdCard = loadCard();

/**
 * 광고가 터져도 화면은 살린다.
 *
 * 지연 require는 *모듈 로드* 실패만 막는다. SDK가 실린 빌드에서 렌더 중에 던지면
 * (초기화 전 요청, 버전 불일치 등) 광고만 빠지는 게 아니라 통계·개요 화면 전체가
 * 흰 화면이 된다. 광고 때문에 말씀 통계를 못 보는 일은 없어야 한다.
 */
class AdErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.warn('네이티브 광고 렌더 실패:', error);
  }

  render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

interface Props {
  /** 어느 화면인가 — 금지 위치면 아무것도 그리지 않는다 (FR-47) */
  placement: AdPlacement;
}

/**
 * 통계·개요 화면 하단의 네이티브 광고 자리 (FR-47).
 *
 * 띄울지 말지만 판정하고, 그리는 일은 NativeAdCard에 맡긴다.
 * 프리미엄 사용자에게는 카드를 아예 렌더하지 않으므로 광고 요청도 가지 않는다.
 */
export function NativeAdSlot({ placement }: Props) {
  const ready = usePremiumStore((s) => s.ready);
  const premium = usePremiumStore((s) => s.entitlement.premium);

  if (NativeAdCard === null) return null;
  if (!ready || !canShowNative(placement, premium)) return null;
  return (
    <AdErrorBoundary>
      <NativeAdCard />
    </AdErrorBoundary>
  );
}
