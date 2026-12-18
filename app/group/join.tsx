// 초대 코드로 그룹에 들어간다 (FR-69). 참여는 프리미엄이 아니다.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../../lib/i18n';
import { useCommunityStore } from '../../lib/store/communityStore';
import { GUEST, useReadingStore } from '../../lib/store/readingStore';
import { isSupabaseConfigured } from '../../lib/supabase';
import { INVITE_LENGTH, isInviteCode, normalizeInviteCode } from '../../src/domain/inviteCode';
import { useStyles, useColors, type Colors } from '../../lib/theme';

export default function JoinGroupScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams<{ code?: string }>();
  const userId = useReadingStore((s) => s.userId);
  const { busy, error, joinGroup, clearError } = useCommunityStore();

  const [code, setCode] = useState(normalizeInviteCode(params.code ?? ''));
  const [nickname, setNickname] = useState('');
  // 초대 링크는 로그인하지 않은 사람에게도 열린다. 그대로 두면 서버가 거절할 때까지 가서
  // 날것의 오류를 본다. 로그인 창은 이 화면 위에 떠서 돌아오면 코드가 그대로 남아 있다
  const signedIn = userId !== GUEST && isSupabaseConfigured;

  const codeOk = isInviteCode(code);
  const ready = codeOk && nickname.trim().length > 0;
  // 다 적기 전부터 "코드를 확인해 주세요"라고 하면 적는 동안 내내 빨간 글씨를 본다
  const showCodeWarning = code.length >= INVITE_LENGTH && !codeOk;

  const submit = async () => {
    clearError();
    const id = await joinGroup(normalizeInviteCode(code), nickname.trim());
    if (id !== null) router.replace('/(tabs)/community');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={c.textSoft} />
        </Pressable>
        <Text style={styles.title}>{t('comm.joinTitle')}</Text>
        <View style={{ width: 26 }} />
      </View>

      {!signedIn ? (
        <View style={styles.gate}>
          <Ionicons name="people-outline" size={48} color={c.dim} />
          <Text style={styles.gateTitle}>{t('comm.gateTitle')}</Text>
          <Text style={styles.gateSub}>
            {isSupabaseConfigured ? t('comm.gateSignedOut') : t('comm.gateNoServer')}
          </Text>
          {isSupabaseConfigured && (
            <Pressable style={styles.gateBtn} onPress={() => router.push('/auth')}>
              <Text style={styles.gateBtnText}>{t('more.login')}</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t('comm.codeLabel')}</Text>
          <TextInput
            style={[styles.input, styles.code]}
            placeholder={t('comm.codePlaceholder')}
            placeholderTextColor={c.faint}
            value={code}
            onChangeText={(text) => setCode(normalizeInviteCode(text))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={INVITE_LENGTH}
          />
          {showCodeWarning && <Text style={styles.warn}>{t('comm.codeInvalid')}</Text>}

          <Text style={styles.label}>{t('comm.nicknameLabel')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('comm.nicknamePlaceholder')}
            placeholderTextColor={c.faint}
            value={nickname}
            onChangeText={setNickname}
            maxLength={20}
          />

          {error !== null && (
            <Pressable onPress={clearError} accessibilityRole="button">
              <Text style={styles.error}>{t(error)}</Text>
            </Pressable>
          )}

          <Pressable
            style={[styles.primary, (!ready || busy) && styles.primaryOff]}
            onPress={() => void submit()}
            disabled={!ready || busy}
          >
            {busy ? (
              <ActivityIndicator color={c.onAccent} />
            ) : (
              <Text style={styles.primaryText}>{t('comm.joinButton')}</Text>
            )}
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    gate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
    gateTitle: { fontSize: 17, fontWeight: '700', color: c.text, marginTop: 4 },
    gateSub: { fontSize: 14, color: c.muted, textAlign: 'center', lineHeight: 21 },
    gateBtn: {
      marginTop: 12,
      backgroundColor: c.accent,
      borderRadius: 12,
      paddingHorizontal: 28,
      paddingVertical: 14,
    },
    gateBtnText: { color: c.bg, fontSize: 15, fontWeight: '700' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    title: { fontSize: 17, fontWeight: '700', color: c.textSoft },
    content: { padding: 20, paddingBottom: 48 },
    label: {
      fontSize: 13,
      fontWeight: '700',
      color: c.textBody,
      marginTop: 18,
      marginBottom: 8,
    },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 14,
      fontSize: 16,
      color: c.text,
    },
    code: {
      fontSize: 22,
      letterSpacing: 4,
      textAlign: 'center',
      fontWeight: '700',
    },
    warn: { color: c.warn, fontSize: 13, marginTop: 8 },
    error: { color: c.accent, fontSize: 13, marginTop: 16, lineHeight: 20 },
    primary: {
      marginTop: 28,
      backgroundColor: c.textSoft,
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: 'center',
    },
    primaryOff: { opacity: 0.4 },
    primaryText: { color: c.onAccent, fontSize: 16, fontWeight: '700' },
  });
