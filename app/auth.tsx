// 계정 화면 — 전화번호 + 인증번호(기본)와 이메일·비밀번호(예전 계정).
//
// 전화번호를 기본으로 둔 이유: 가입 단계를 하나로 줄인다. 비밀번호를 만들지도, 메일함을
// 열지도 않는다. 교회 공동체 앱이라 메일보다 번호가 익숙한 사용자가 많다.
//
// `intent=start`면 없는 번호로도 계정을 만든다(무료 시작). 그냥 로그인일 때는 만들지 않는다 —
// 번호를 하나 잘못 누른 사용자가 빈 계정으로 들어가면 제 기록이 사라진 것으로 본다.

import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { useReadingStore } from '../lib/store/readingStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { emailBlockReason, MIN_PASSWORD, phoneBlockReason } from '../src/domain/authInput';
import { formatPhone, normalizeOtp, OTP_LENGTH } from '../src/domain/phone';
import { useStyles, useColors, type Colors } from '../lib/theme';

export default function AuthScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const { intent } = useLocalSearchParams<{ intent?: string }>();
  const allowSignUp = intent === 'start';

  const requestPhoneCode = useReadingStore((s) => s.requestPhoneCode);
  const confirmPhoneCode = useReadingStore((s) => s.confirmPhoneCode);
  const signIn = useReadingStore((s) => s.signIn);
  const signUp = useReadingStore((s) => s.signUp);

  const [way, setWay] = useState<'phone' | 'email'>('phone');
  const [phone, setPhone] = useState('');
  /** 인증번호를 실제로 보낸 번호(E.164). 입력창을 고쳐도 확인은 이 번호로 한다 */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [emailMode, setEmailMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 버튼을 죽여 두기만 하면 사용자는 앱이 고장 난 줄 안다 — 왜 못 보내는지 적어 준다
  const phoneBlock = phoneBlockReason(phone);
  const emailBlock = emailBlockReason(email, password);
  const hint =
    way === 'phone'
      ? phoneBlock === 'format'
        ? t('auth.hintPhoneFormat')
        : null
      : emailBlock === 'email'
        ? t('auth.hintEmail')
        : emailBlock === 'password'
          ? t('auth.hintPassword', { n: MIN_PASSWORD })
          : null;

  const run = async (task: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('auth.failed'));
    } finally {
      // finally로 풀지 않으면 한 번 실패한 뒤 버튼이 영구히 죽는다
      setBusy(false);
    }
  };

  const sendCode = (): void =>
    void run(async () => {
      setSentTo(await requestPhoneCode(phone, allowSignUp));
      setCode('');
    });

  const verifyCode = (): void =>
    void run(async () => {
      await confirmPhoneCode(sentTo ?? phone, code);
      router.back();
    });

  const submitEmail = (): void =>
    void run(async () => {
      if (emailMode === 'in') await signIn(email.trim(), password);
      else await signUp(email.trim(), password);
      router.back();
    });

  const Header = (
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
  );

  // 키가 없는 빌드에서는 계정을 만들 수 없다 — 버튼을 눌러 보고 알게 하지 않는다
  if (!isSupabaseConfigured) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        {Header}
        <View style={styles.body}>
          <Text style={styles.title}>{t('auth.unavailableTitle')}</Text>
          <Text style={styles.sub}>{t('auth.unavailableSub')}</Text>
          <Pressable style={styles.btn} onPress={() => router.back()}>
            <Text style={styles.btnText}>{t('auth.continueFree')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {Header}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>
            {allowSignUp ? t('auth.startTitle') : t('auth.loginTitle')}
          </Text>
          <Text style={styles.sub}>
            {way === 'phone' ? t('auth.phoneSub') : t('auth.emailSub')}
          </Text>

          {way === 'phone' ? (
            sentTo === null ? (
              <>
                <TextInput
                  style={styles.input}
                  placeholder={t('auth.phonePlaceholder')}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  value={phone}
                  onChangeText={setPhone}
                  placeholderTextColor={c.faint}
                />
                {hint ? <Text style={styles.hint}>{hint}</Text> : null}
                <Submit
                  busy={busy}
                  disabled={phoneBlock !== null}
                  label={t('auth.sendCode')}
                  onPress={sendCode}
                />
              </>
            ) : (
              <>
                <Text style={styles.sentTo}>
                  {t('auth.codeSentTo', { phone: formatPhone(sentTo) })}
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={t('auth.codePlaceholder', { n: OTP_LENGTH })}
                  keyboardType="number-pad"
                  autoComplete="sms-otp"
                  textContentType="oneTimeCode"
                  maxLength={OTP_LENGTH + 2}
                  value={code}
                  onChangeText={setCode}
                  placeholderTextColor={c.faint}
                />
                <Submit
                  busy={busy}
                  disabled={normalizeOtp(code) === null}
                  label={t('auth.verify')}
                  onPress={verifyCode}
                />
                <View style={styles.subActions}>
                  <Pressable onPress={sendCode} disabled={busy}>
                    <Text style={styles.link}>{t('auth.resend')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSentTo(null);
                      setCode('');
                      setError(null);
                    }}
                    disabled={busy}
                  >
                    <Text style={styles.link}>{t('auth.changeNumber')}</Text>
                  </Pressable>
                </View>
              </>
            )
          ) : (
            <>
              <TextInput
                style={styles.input}
                placeholder={t('auth.email')}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                placeholderTextColor={c.faint}
              />
              <TextInput
                style={styles.input}
                placeholder={t('auth.password')}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
                placeholderTextColor={c.faint}
              />
              {hint ? <Text style={styles.hint}>{hint}</Text> : null}
              <Submit
                busy={busy}
                disabled={emailBlock !== null}
                label={emailMode === 'in' ? t('auth.signIn') : t('auth.signUp')}
                onPress={submitEmail}
              />
              <Pressable
                onPress={() => setEmailMode(emailMode === 'in' ? 'up' : 'in')}
                style={styles.center}
              >
                <Text style={styles.link}>
                  {emailMode === 'in' ? t('auth.toSignUp') : t('auth.toSignIn')}
                </Text>
              </Pressable>
            </>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() => {
              setWay(way === 'phone' ? 'email' : 'phone');
              setError(null);
            }}
            style={styles.switchWay}
          >
            <Text style={styles.switchWayText}>
              {way === 'phone' ? t('auth.useEmail') : t('auth.usePhone')}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Submit({
  busy,
  disabled,
  label,
  onPress,
}: {
  busy: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const off = busy || disabled;
  return (
    <Pressable style={[styles.btn, off && styles.btnOff]} onPress={onPress} disabled={off}>
      {busy ? (
        <ActivityIndicator color={c.onAccent} />
      ) : (
        <Text style={styles.btnText}>{label}</Text>
      )}
    </Pressable>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    header: { paddingHorizontal: 16, paddingTop: 4 },
    body: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32 },
    title: { fontSize: 28, fontWeight: '700', color: c.text },
    sub: {
      fontSize: 14,
      color: c.muted,
      marginTop: 6,
      marginBottom: 24,
      lineHeight: 20,
    },
    sentTo: { fontSize: 14, color: c.textBody, marginBottom: 12 },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 14,
      fontSize: 16,
      color: c.text,
      marginBottom: 12,
    },
    error: { color: c.accent, fontSize: 13, marginTop: 12 },
    hint: { color: c.muted, fontSize: 13, marginTop: 2, marginBottom: 6 },
    btn: {
      backgroundColor: c.text,
      borderRadius: 12,
      paddingVertical: 16,
      alignItems: 'center',
      marginTop: 8,
    },
    btnOff: { opacity: 0.4 },
    btnText: { color: c.onAccent, fontSize: 16, fontWeight: '600' },
    subActions: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 18,
    },
    center: { alignItems: 'center', marginTop: 18 },
    link: { color: c.accent, fontSize: 14, fontWeight: '600' },
    switchWay: { alignItems: 'center', marginTop: 28 },
    switchWayText: {
      color: c.muted,
      fontSize: 14,
      textDecorationLine: 'underline',
    },
  });
