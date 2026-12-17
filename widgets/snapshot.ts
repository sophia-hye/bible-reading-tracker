// 위젯과 앱이 함께 보는 값의 모양 (FR-25).
//
// 위젯 컴포넌트는 'widget' 디렉티브가 붙어 별도 번들로 컴파일되므로 앱 쪽 코드를
// 끌어다 쓸 수 없다. 숫자 다듬기는 도메인(src/domain/widgetSnapshot.ts)이 하고,
// 이 파일은 그 타입에 위젯 이름과 초기 props만 붙여 넘긴다.

import { WIDGET_DEFAULT, type WidgetSnapshot } from '../src/domain/widgetSnapshot';

export type ReadingWidgetProps = WidgetSnapshot;

/** 위젯 이름 — app.json의 expo-widgets.widgets[].name과 같아야 한다 */
export const READING_WIDGET = 'ReadingProgress';

/**
 * 앱이 한 번도 값을 밀어 넣지 않았을 때 보이는 모습.
 *
 * 빌드 시점에 번들로 굳는 값이라 그때는 사용자 언어를 알 수 없다 — 기본 언어인
 * 한국어로 적는다. 앱이 한 번 돌면 지금 언어로 갈아치운다.
 */
export const READING_WIDGET_INITIAL: ReadingWidgetProps = {
  ...WIDGET_DEFAULT,
  title: '성경 통독',
  emptyLabel: '앱에서 통독을 시작해 보세요',
};
