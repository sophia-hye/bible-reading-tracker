import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useT } from '../../lib/i18n';
import { useColors } from '../../lib/theme';

function Dot({ focused }: { focused: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 9,
        height: 9,
        borderRadius: 5,
        borderWidth: 1.5,
        backgroundColor: focused ? c.text : 'transparent',
        borderColor: focused ? c.text : c.dim,
      }}
    />
  );
}

export default function TabsLayout() {
  const c = useColors();
  const t = useT();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.text,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontSize: 11, marginTop: 2 },
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab.home'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
      {/*
        성경이 탭에 올라오고 트래커와 기록이 '기록' 한 칸으로 합쳐졌다 — 왜인지는
        app/(tabs)/records.tsx와 app/(tabs)/bible.tsx에 적어 두었다.
      */}
      <Tabs.Screen
        name="bible"
        options={{
          title: t('tab.bible'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: t('tab.records'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
      {/*
        QT가 '더보기'가 비운 칸을 받았다 — 전에는 커뮤니티 탭 안쪽에만 길이 있어서
        그룹에 들어가야만 묵상을 쓸 수 있었다 (app/(tabs)/qt.tsx, 계획 2.56).
      */}
      <Tabs.Screen
        name="qt"
        options={{
          title: t('tab.qt'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: t('tab.community'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
    </Tabs>
  );
}
