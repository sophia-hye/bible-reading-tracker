// 차단 목록 (FR-38).
//
// 차단할 수 있다면 푸는 자리도 있어야 한다 - 없으면 잘못 누른 사람이 영영 못 되돌린다.
// 설정에서 들어온다.
//
// 나를 차단한 사람은 여기 없다. 알려 주면 차단이 또 다른 다툼거리가 되기 때문이다
// (0021_block.sql).

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale, useT } from '../lib/i18n';
import { useCommunityStore } from '../lib/store/communityStore';
import { useColors, useStyles, type Colors } from '../lib/theme';
import { formatDay } from '../src/domain/clockText';

export default function BlocksScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const blocks = useCommunityStore((s) => s.blocks);
  const loading = useCommunityStore((s) => s.loading);
  const busy = useCommunityStore((s) => s.busy);
  const setBlock = useCommunityStore((s) => s.setBlock);
  const loadBlocks = useCommunityStore((s) => s.loadBlocks);

  useFocusEffect(
    useCallback(() => {
      void loadBlocks();
    }, [loadBlocks]),
  );

  const unblock = (userId: string, who: string) => {
    Alert.alert(t('block.unblockTitle', { who }), t('block.unblockBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('block.unblock'), onPress: () => void setBlock(userId, false) },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('block.listTitle')}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {blocks === null && loading && <ActivityIndicator style={styles.spinner} color={c.muted} />}

        {blocks !== null && blocks.length === 0 && (
          <View style={styles.empty}>
            <Ionicons name="person-outline" size={44} color={c.dim} />
            <Text style={styles.emptyBody}>{t('block.listEmpty')}</Text>
          </View>
        )}

        {blocks !== null && blocks.length > 0 && (
          <>
            <Text style={styles.lead}>{t('block.listLead')}</Text>
            {blocks.map((person) => (
              <View key={person.userId} style={styles.row}>
                <View style={styles.rowBody}>
                  <Text style={styles.name} numberOfLines={1}>
                    {person.nickname ?? t('comm.leftMember')}
                  </Text>
                  <Text style={styles.when}>
                    {t('block.since', {
                      day: formatDay(new Date(person.blockedAt), locale),
                    })}
                  </Text>
                </View>
                <Pressable
                  style={styles.undo}
                  onPress={() => unblock(person.userId, person.nickname ?? t('comm.leftMember'))}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  <Text style={styles.undoText}>{t('block.unblock')}</Text>
                </Pressable>
              </View>
            ))}
          </>
        )}
      </ScrollView>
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
      paddingVertical: 12,
    },
    title: { fontSize: 17, fontWeight: '700', color: c.textSoft },
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
    spinner: { marginTop: 40 },
    lead: { fontSize: 13, color: c.muted, lineHeight: 20, marginBottom: 16 },
    empty: { alignItems: 'center', marginTop: 72, paddingHorizontal: 24 },
    emptyBody: { fontSize: 14, color: c.muted, marginTop: 12, textAlign: 'center', lineHeight: 21 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      marginBottom: 8,
    },
    rowBody: { flex: 1 },
    name: { fontSize: 15, fontWeight: '600', color: c.text },
    when: { fontSize: 12, color: c.muted, marginTop: 3 },
    undo: {
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: c.surfaceAlt,
    },
    undoText: { fontSize: 13, fontWeight: '600', color: c.textBody },
  });
