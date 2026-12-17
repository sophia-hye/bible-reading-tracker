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
      <Tabs.Screen
        name="community"
        options={{
          title: t('tab.community'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('tab.more'),
          tabBarIcon: ({ focused }) => <Dot focused={focused} />,
        }}
      />
    </Tabs>
  );
}
