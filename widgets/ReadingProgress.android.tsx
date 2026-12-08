import { Column, Text } from '@expo/ui/jetpack-compose';
import { createWidget } from 'expo-widgets';
import { READING_WIDGET, READING_WIDGET_INITIAL, type ReadingWidgetProps } from './snapshot';

/**
 * 홈 화면 위젯 — 통독 진행률 (FR-25, Android).
 *
 * iOS와 같은 값을 보여 주지만 쓸 수 있는 컴포넌트가 다르다(Jetpack Compose Glance).
 * 지원 범위가 Box·Column·Row·Text·Image·Button 정도로 좁아 진행 막대 대신 숫자로 적는다 —
 * 지원 밖 컴포넌트는 위젯 자리에 "View not found"로 표시된다.
 *
 * Android에는 타임라인이 없어 앱이 updateSnapshot을 부를 때만 값이 바뀐다.
 */
const ReadingProgress = (props: ReadingWidgetProps) => {
  'widget';
  const empty = props.totalChapters <= 0;
  return (
    <Column>
      <Text key="title" style={{ fontSize: 13, fontWeight: '600' }}>
        {props.title}
      </Text>
      {empty ? (
        <Text key="empty" style={{ fontSize: 15, fontWeight: '500' }}>
          {props.emptyLabel}
        </Text>
      ) : (
        <Text key="percent" style={{ fontSize: 34, fontWeight: 'bold' }}>
          {`${props.percent}%`}
        </Text>
      )}
      {empty ? null : (
        <Text key="count" style={{ fontSize: 13 }}>
          {props.countLabel}
        </Text>
      )}
      {props.streakLabel.length > 0 ? (
        <Text key="streak" style={{ fontSize: 13, fontWeight: '500' }}>
          {props.streakLabel}
        </Text>
      ) : null}
      {props.todayLabel.length > 0 ? (
        <Text key="today" style={{ fontSize: 12 }}>
          {props.todayLabel}
        </Text>
      ) : null}
    </Column>
  );
};

export default createWidget<ReadingWidgetProps>(
  READING_WIDGET,
  ReadingProgress,
  READING_WIDGET_INITIAL,
);
