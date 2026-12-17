import { Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { PlatformColor } from 'react-native';
import { READING_WIDGET, READING_WIDGET_INITIAL, type ReadingWidgetProps } from './snapshot';

const SECONDARY = foregroundStyle({ type: 'hierarchical', style: 'secondary' });

/**
 * 홈 화면 위젯 — 통독 진행률 (FR-25, iOS).
 *
 * 'widget' 디렉티브가 붙은 함수는 별도 번들로 컴파일되어 격리된 런타임에서 돈다.
 * 그래서 훅·상태·비동기를 쓸 수 없고, 번역표도 들출 수 없다 — 숫자든 글자든 전부
 * props로 들어온다. 앱이 updateSnapshot으로 밀어 넣는다(lib/widget/readingWidget.ts).
 *
 * totalChapters가 0이면 아직 받은 값이 없거나 프리미엄이 끝난 상태다. 그때 "0 / 0장"을
 * 띄우면 고장으로 보이므로 안내 한 줄로 바꾼다.
 *
 * iOS 17부터 루트 뷰에 containerBackground가 없으면 위젯이 플레이스홀더로 남는다.
 * 자리가 바뀌는 자식에는 key를 준다 — 조건으로 줄 수가 달라지면 위치만으로는 같은
 * 줄로 인식되지 않는다.
 */
const ReadingProgress = (props: ReadingWidgetProps) => {
  'widget';
  const empty = props.totalChapters <= 0;
  return (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[containerBackground(PlatformColor('systemBackground'), 'widget')]}
    >
      <Text key="title" modifiers={[font({ size: 13, weight: 'semibold' }), SECONDARY]}>
        {props.title}
      </Text>
      {empty ? (
        <Text key="empty" modifiers={[font({ size: 15, weight: 'medium' })]}>
          {props.emptyLabel}
        </Text>
      ) : (
        <Text key="percent" modifiers={[font({ size: 34, weight: 'bold', design: 'rounded' })]}>
          {`${props.percent}%`}
        </Text>
      )}
      {empty ? null : (
        <Text key="count" modifiers={[font({ size: 13 }), SECONDARY]}>
          {props.countLabel}
        </Text>
      )}
      <Spacer key="spacer" />
      {props.streakLabel.length > 0 ? (
        <Text key="streak" modifiers={[font({ size: 13, weight: 'medium' })]}>
          {props.streakLabel}
        </Text>
      ) : null}
      {props.todayLabel.length > 0 ? (
        <Text key="today" modifiers={[font({ size: 12 }), SECONDARY]}>
          {props.todayLabel}
        </Text>
      ) : null}
    </VStack>
  );
};

export default createWidget<ReadingWidgetProps>(
  READING_WIDGET,
  ReadingProgress,
  READING_WIDGET_INITIAL,
);
