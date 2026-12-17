import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function QtScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('qt.title')}</Text>
        <View style={{ width: 26 }} />
      </View>
      <View style={styles.body}>
        <Ionicons name="leaf-outline" size={48} color={c.dim} />
        <Text style={styles.h}>{t('qt.soon')}</Text>
        <Text style={styles.sub}>{t('qt.soonBody')}</Text>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 4,
    },
    title: { fontSize: 20, fontWeight: '700', color: c.text },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 40,
      gap: 10,
    },
    h: { fontSize: 22, fontWeight: '700', color: c.text, marginTop: 8 },
    sub: { fontSize: 14, color: c.muted, textAlign: 'center', lineHeight: 21 },
  });
