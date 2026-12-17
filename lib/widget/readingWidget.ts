// 홈 화면 위젯에 값을 밀어 넣는다 (FR-25).
//
// 위젯은 격리된 런타임에서 돌아 DB도 번역표도 읽을 수 없다. 그래서 앱이 화면에서 이미
// 센 값과 지금 언어로 만든 글자를 도메인(widgetSnapshot)에 통과시켜 건네준다.
//
// expo-widgets를 정적으로 import하지 않는다. 네이티브 모듈이라 Expo Go에서는 불러오는
// 것만으로 터지고, 그러면 홈 화면이 위젯과 함께 죽는다 — 광고·결제와 같은 이유다.
// 실제 위젯 동작은 EAS 개발 빌드에서 확인한다.

import { gateLoad } from '../../src/domain/nativeGate';
import {
  emptyWidget,
  widgetSnapshot,
  type WidgetSnapshot,
} from '../../src/domain/widgetSnapshot';
import { hasExpoModule } from '../native/available';

interface WidgetHandle {
  updateSnapshot: (props: WidgetSnapshot) => void;
  reload: () => void;
}

/** 위젯에 들어가는 글자 — 호출부가 지금 언어로 만들어 넘긴다 */
export interface ReadingWidgetLabels {
  title: string;
  emptyLabel: string;
  countLabel: (readChapters: number, totalChapters: number) => string;
  streakLabel: (streak: number) => string;
}

let handle: WidgetHandle | null = null;
let widgetMissing = false;

function loadWidget(): WidgetHandle | null {
  if (handle !== null || widgetMissing) return handle;
  // 네이티브 모듈이 있는지 먼저 묻는다. 없는 채로 require하면 expo-widgets가 모듈
  // 수준에서 던지고 Metro가 그것을 치명 오류로 보고한다(src/domain/nativeGate.ts).
  handle = gateLoad<WidgetHandle>({
    available: hasExpoModule('ExpoWidgets'),
    label: '위젯',
    // 위젯 모듈을 불러오는 것이 곧 createWidget 등록이다 — 네이티브가 레이아웃을 알게 된다
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    load: () => (require('../../widgets/ReadingProgress') as { default: WidgetHandle }).default,
    warn: console.warn,
  });
  if (handle === null) widgetMissing = true;
  return handle;
}

/** 같은 값을 다시 밀어 넣지 않기 위한 마지막 스냅샷 */
let lastPushed: string | null = null;

/**
 * 진행률·연속 일수·오늘의 읽기를 위젯에 반영한다.
 *
 * 값이 지난번과 같으면 아무것도 하지 않는다 — 체크 하나마다 reload를 부르면
 * iOS가 위젯 갱신 예산을 깎아 정작 필요할 때 멈춘다.
 */
export function pushReadingWidget(
  input: { readChapters: number; totalChapters: number; streak: number; todayLabel: string },
  labels: ReadingWidgetLabels,
): void {
  pushSnapshot(widgetSnapshot({ ...input, ...labels }));
}

/**
 * 위젯을 빈 상태로 되돌린다. 프리미엄이 끝났을 때 쓴다 —
 * 아무것도 하지 않으면 결제가 끝난 뒤에도 마지막 진도가 홈 화면에 남는다.
 */
export function clearReadingWidget(labels: Pick<ReadingWidgetLabels, 'title' | 'emptyLabel'>): void {
  pushSnapshot(emptyWidget(labels));
}

function pushSnapshot(snapshot: WidgetSnapshot): void {
  const encoded = JSON.stringify(snapshot);
  if (encoded === lastPushed) return;

  const widget = loadWidget();
  if (widget === null) return;
  try {
    widget.updateSnapshot(snapshot);
    widget.reload();
    lastPushed = encoded;
  } catch (error) {
    console.warn('위젯 갱신 실패:', error);
  }
}
