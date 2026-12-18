// 마이페이지 — 계정, 구독, 유료 역본을 한 화면에 모은다 (FR-54).
//
// 왜 한 화면인가: 사용자가 "내 것"으로 여기는 것(누구로 로그인했는지, 무엇을 결제했는지)이
// 더보기 목록 사이에 흩어져 있었다. 기기를 바꾼 사용자가 가장 먼저 찾는 자리다.
//
// 구독과 역본은 **계정이 아니라 스토어**에 붙는다. 그래서 게스트도 이 화면에서 결제할 수
// 있고, 로그아웃해도 결제가 사라지지 않는다 (premiumStore의 주석).

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { manageSubscriptionsUrl } from '../lib/legalLinks';
import { usePremiumStore } from '../lib/store/premiumStore';
import { signOutAfterSync } from '../src/services/signOutService';
import { GUEST, useReadingStore } from '../lib/store/readingStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { deletionAvailability } from '../src/domain/account';
import { formatPhone } from '../src/domain/phone';
import { PAID_VERSIONS } from '../src/domain/versionCatalog';
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function AccountScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();

  const userId = useReadingStore((s) => s.userId);
  const email = useReadingStore((s) => s.email);
  const phone = useReadingStore((s) => s.phone);
  const syncing = useReadingStore((s) => s.syncing);
  const sync = useReadingStore((s) => s.sync);
  const signOut = useReadingStore((s) => s.signOut);
  const deleteAccount = useReadingStore((s) => s.deleteAccount);

  const entitlement = usePremiumStore((s) => s.entitlement);
  const ownedVersions = usePremiumStore((s) => s.ownedVersions);
  const versionProducts = usePremiumStore((s) => s.versionProducts);
  const busy = usePremiumStore((s) => s.busy);
  const error = usePremiumStore((s) => s.error);
  const loadVersionProducts = usePremiumStore((s) => s.loadVersionProducts);
  const buyVersion = usePremiumStore((s) => s.buyVersion);
  const restore = usePremiumStore((s) => s.restore);
  const clearError = usePremiumStore((s) => s.clearError);

  const signedIn = userId !== GUEST;
  const canDelete = deletionAvailability({
    signedIn,
    remoteConfigured: isSupabaseConfigured,
  });

  // 탈퇴는 premiumStore의 busy와 다른 일이다 — 결제 중에 탈퇴 버튼이 같이 멈추면 안 된다
  const [deleting, setDeleting] = useState(false);
  // 나가기 전 동기화가 도는 동안 버튼이 살아 있으면 두 번 눌린다
  const [signingOut, setSigningOut] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    void loadVersionProducts();
  }, [loadVersionProducts]);

  // 화면을 떠나며 오류를 남기면 다음에 열 때 지난 오류가 먼저 보인다
  useEffect(() => clearError, [clearError]);

  const identity = phone !== null ? formatPhone(phone) : (email ?? t('account.guest'));
  const identitySub = signedIn ? t('account.freeAccount') : t('account.guestSub');

  const priceOf = (productId: string): string | null =>
    versionProducts.find((product) => product.productId === productId)?.priceLabel ?? null;

  /**
   * 나가기 전에 무엇이 안 보이게 되고 무엇이 남는지 먼저 말한다. 확인을 누르면 마지막으로
   * 한 번 더 올리고 나간다 - 기기의 기록은 지워지지 않지만, 나간 뒤 앱을 지우거나 다른
   * 기기에서 로그인하면 아직 못 올린 것은 이 기기에만 남는다.
   */
  const runSignOut = useCallback(async (): Promise<void> => {
    setSigningOut(true);
    try {
      const { synced } = await signOutAfterSync({ sync, signOut });
      // 못 올렸어도 로그아웃은 됐다. 숨기지 않고 사실대로 알린다
      if (!synced) Alert.alert(t('account.signOutTitle'), t('account.signOutNotSynced'));
    } catch {
      Alert.alert(t('account.signOutFailedTitle'), t('account.signOutFailedBody'));
    } finally {
      setSigningOut(false);
    }
  }, [sync, signOut, t]);

  const onSignOut = (): void => {
    Alert.alert(t('account.signOutTitle'), t('account.signOutBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      {
        text: t('account.signOut'),
        style: 'destructive',
        onPress: () => void runSignOut(),
      },
    ]);
  };

  /**
   * 되돌릴 수 없으므로 두 번 묻는다. 첫 물음은 무엇이 지워지는지, 두 번째는 마지막 확인이다.
   * 한 번만 물으면 목록을 스크롤하다 잘못 누른 손가락이 기록을 지운다.
   */
  const runDelete = useCallback(async (): Promise<void> => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteAccount();
      Alert.alert(t('account.deleteDoneTitle'), t('account.deleteDoneBody'), [
        { text: t('auth.close'), onPress: () => router.back() },
      ]);
    } catch (cause: unknown) {
      // 서버가 거절하면 아무것도 지워지지 않았다(accountService) — 그 사실까지 문구에 담는다
      console.warn('계정 삭제 실패:', cause);
      setDeleteError(t('account.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  }, [deleteAccount, router, t]);

  const onDelete = (): void => {
    if (canDelete !== 'ok') {
      setDeleteError(t('account.deleteUnavailable'));
      return;
    }
    Alert.alert(t('account.deleteTitle'), t('account.deleteBody'), [
      { text: t('account.cancel'), style: 'cancel' },
      {
        text: t('account.delete'),
        style: 'destructive',
        onPress: () => {
          Alert.alert(t('account.deleteConfirmTitle'), t('account.deleteConfirmBody'), [
            { text: t('account.cancel'), style: 'cancel' },
            {
              text: t('account.deleteConfirm'),
              style: 'destructive',
              onPress: () => void runDelete(),
            },
          ]);
        },
      },
    ]);
  };

  const openManage = (): void => {
    Linking.openURL(manageSubscriptionsUrl()).catch((cause: unknown) =>
      console.warn('구독 관리 링크를 열지 못했습니다:', cause),
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('auth.close')}
        >
          <Ionicons name="close" size={26} color={c.textSoft} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('account.title')}</Text>

        {/* 계정 */}
        <View style={styles.card}>
          <View style={styles.idRow}>
            <Ionicons
              name={signedIn ? 'person-circle' : 'person-circle-outline'}
              size={44}
              color={signedIn ? c.accent : c.dim}
            />
            <View style={styles.idText}>
              <Text style={styles.idName}>{identity}</Text>
              <Text style={styles.idSub}>{identitySub}</Text>
            </View>
          </View>
          {signedIn ? (
            <>
              <Pressable style={styles.row} onPress={() => void sync()} disabled={syncing}>
                <Ionicons name="sync-outline" size={20} color={c.muted} style={styles.rowIcon} />
                <Text style={styles.rowLabel}>
                  {syncing ? t('account.syncing') : t('account.syncNow')}
                </Text>
              </Pressable>
              <Pressable style={styles.row} onPress={onSignOut} disabled={deleting || signingOut}>
                <Ionicons
                  name="log-out-outline"
                  size={20}
                  color={c.accent}
                  style={styles.rowIcon}
                />
                <Text style={[styles.rowLabel, styles.danger]}>{t('account.signOut')}</Text>
                {signingOut && <ActivityIndicator size="small" color={c.accent} />}
              </Pressable>
              {/* 탈퇴는 로그아웃보다 아래, 안내 문구와 함께 둔다 — 둘을 나란히 놓으면 잘못 누른다 */}
              <Pressable
                style={styles.row}
                onPress={onDelete}
                disabled={deleting}
                accessibilityRole="button"
                accessibilityLabel={t('account.delete')}
              >
                <Ionicons name="trash-outline" size={20} color={c.muted} style={styles.rowIcon} />
                <Text style={styles.rowLabel}>
                  {deleting ? t('account.deleting') : t('account.delete')}
                </Text>
                {deleting && <ActivityIndicator size="small" color={c.muted} />}
              </Pressable>
              <Text style={styles.note}>{t('account.deleteSubNote')}</Text>
              {deleteError !== null && <Text style={styles.deleteError}>{deleteError}</Text>}
            </>
          ) : isSupabaseConfigured ? (
            <Pressable style={styles.row} onPress={() => router.push('/auth')}>
              <Ionicons name="log-in-outline" size={20} color={c.accent} style={styles.rowIcon} />
              <Text style={[styles.rowLabel, styles.danger]}>{t('account.signIn')}</Text>
              <Ionicons name="chevron-forward" size={16} color={c.dim} />
            </Pressable>
          ) : (
            <Text style={styles.note}>{t('account.cloudOff')}</Text>
          )}
        </View>

        {/* 구독 */}
        <Text style={styles.sectionTitle}>{t('account.subscription')}</Text>
        <View style={styles.card}>
          <Pressable style={styles.rowFirst} onPress={() => router.push('/premium')}>
            <Ionicons name="star-outline" size={20} color={c.muted} style={styles.rowIcon} />
            <Text style={styles.rowLabel}>
              {entitlement.premium ? t('premium.active') : t('account.subFree')}
            </Text>
            <Text style={styles.rowValue}>{entitlement.premium ? '' : t('account.subSee')}</Text>
            <Ionicons name="chevron-forward" size={16} color={c.dim} style={styles.rowChevron} />
          </Pressable>
          {entitlement.premium && (
            <>
              <Text style={styles.note}>
                {entitlement.expiresAt === null
                  ? t('premium.activeLifetime')
                  : t('premium.activeUntil', {
                      date: entitlement.expiresAt.slice(0, 10),
                    })}
              </Text>
              {/* 해지 경로는 스토어에만 있다 — 앱 안에서 링크를 제공한다 */}
              <Pressable style={styles.row} onPress={openManage}>
                <Ionicons name="open-outline" size={20} color={c.muted} style={styles.rowIcon} />
                <Text style={styles.rowLabel}>{t('premium.manage')}</Text>
              </Pressable>
            </>
          )}
          <Pressable style={styles.row} onPress={() => void restore()} disabled={busy}>
            <Ionicons name="refresh-outline" size={20} color={c.muted} style={styles.rowIcon} />
            <Text style={styles.rowLabel}>{t('account.restore')}</Text>
            {busy && <ActivityIndicator size="small" color={c.muted} />}
          </Pressable>
        </View>

        {/* 유료 역본 — 구독과 따로 파는 단품 (FR-50~53) */}
        <Text style={styles.sectionTitle}>{t('account.versions')}</Text>
        <View style={styles.card}>
          {PAID_VERSIONS.map((version, index) => {
            const owned = ownedVersions.includes(version.id);
            const price = priceOf(version.productId);
            const sellable = version.blocked === null && price !== null;
            return (
              <Pressable
                key={version.id}
                style={index === 0 ? styles.rowFirst : styles.row}
                disabled={!sellable || owned || busy}
                onPress={() => void buyVersion(version.productId)}
                accessibilityRole="button"
              >
                <Ionicons
                  name={
                    owned ? 'checkmark-circle' : sellable ? 'cart-outline' : 'lock-closed-outline'
                  }
                  size={20}
                  color={owned ? c.accent : c.muted}
                  style={styles.rowIcon}
                />
                <View style={styles.versionText}>
                  <Text style={styles.rowLabel}>{version.label}</Text>
                  <Text style={styles.versionAttribution}>{version.attribution}</Text>
                </View>
                <Text style={styles.rowValue}>
                  {owned
                    ? t('account.versionOwned')
                    : sellable
                      ? (price ?? t('account.versionBuy'))
                      : t('account.versionLocked')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>{t('account.versionsHint')}</Text>

        {error !== null && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: { paddingHorizontal: 16, paddingTop: 4 },
    content: { padding: 20, paddingBottom: 40 },
    title: { fontSize: 30, fontWeight: '700', color: c.text, marginBottom: 16 },
    card: {
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
      marginBottom: 16,
    },
    idRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
    idText: { flex: 1 },
    idName: { fontSize: 18, fontWeight: '700', color: c.text },
    idSub: { fontSize: 13, color: c.muted, marginTop: 4, lineHeight: 18 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 16,
      borderTopWidth: 1,
      borderTopColor: c.bg,
    },
    rowFirst: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 16,
    },
    rowIcon: { width: 28 },
    rowLabel: { flex: 1, fontSize: 15, color: c.textBody },
    rowValue: { fontSize: 14, color: c.muted },
    rowChevron: { marginLeft: 6 },
    danger: { color: c.accent },
    versionText: { flex: 1 },
    versionAttribution: {
      fontSize: 12,
      color: c.faint,
      marginTop: 3,
      lineHeight: 17,
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: c.muted,
      marginBottom: 8,
      marginLeft: 4,
    },
    note: {
      paddingHorizontal: 14,
      paddingBottom: 14,
      fontSize: 13,
      color: c.muted,
      lineHeight: 19,
    },
    hint: {
      fontSize: 12,
      color: c.faint,
      lineHeight: 18,
      marginTop: -8,
      marginBottom: 16,
      marginLeft: 4,
    },
    error: { color: c.accent, fontSize: 13, marginTop: 4 },
    deleteError: {
      color: c.accent,
      fontSize: 13,
      paddingHorizontal: 14,
      paddingBottom: 14,
      lineHeight: 19,
    },
  });
