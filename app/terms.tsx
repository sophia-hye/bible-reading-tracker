// 약관과 공동체 가이드라인 동의 (FR-38).
//
// Google Play의 UGC 정책은 "이용자가 콘텐츠를 만들거나 올리기 전에 약관에 동의하게 할 것"을
// 요구한다. 그래서 이 화면은 글을 올리는 길목에 선다.
//
// **규칙을 화면 안에 적는다.** 링크만 걸면 아무도 읽지 않고, 읽지 않은 동의는 동의가
// 아니다. 전문은 링크로 두되 핵심은 여기 적어 둔다 - 특히 "여기가 어떤 자리인지"를.
// 초대받아 들어온 교회 그룹에 기도제목을 올리는 사람에게는 법률 문구보다 그게 먼저다.
//
// 체크 상자를 따로 두지 않는다. 단추 하나에 "읽고 동의합니다"라고 적는 편이 정직하다 -
// 체크를 누르게 해도 읽었는지는 알 수 없고, 한 번 더 누르게 할 뿐이다.

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { privacyUrl, termsUrl } from '../lib/legalLinks';
import { useCommunityStore } from '../lib/store/communityStore';
import { useColors, useStyles, type Colors } from '../lib/theme';

/** 지켜야 할 것 - 가이드라인의 큰 갈래를 그대로 가져온다 */
const RULES = ['harass', 'sexual', 'violence', 'hate', 'privacy', 'spam'] as const;

export default function TermsScreen() {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const acceptTerms = useCommunityStore((s) => s.acceptTerms);
  const busy = useCommunityStore((s) => s.busy);

  const terms = termsUrl();
  const privacy = privacyUrl();

  const agree = () => {
    void acceptTerms().then((ok) => {
      if (ok) router.back();
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('terms.title')}</Text>
        <Text style={styles.lead}>{t('terms.lead')}</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('terms.placeTitle')}</Text>
          <Text style={styles.cardBody}>{t('terms.placeBody')}</Text>
        </View>

        <Text style={styles.section}>{t('terms.rulesTitle')}</Text>
        {RULES.map((rule) => (
          <View key={rule} style={styles.rule}>
            <Ionicons name="close-circle-outline" size={17} color={c.accent} style={styles.bullet} />
            <Text style={styles.ruleText}>{t(`terms.rule.${rule}`)}</Text>
          </View>
        ))}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('terms.toolsTitle')}</Text>
          <Text style={styles.cardBody}>{t('terms.toolsBody')}</Text>
        </View>

        {(terms !== null || privacy !== null) && (
          <View style={styles.links}>
            {terms !== null && (
              <Pressable onPress={() => void Linking.openURL(terms)} accessibilityRole="link">
                <Text style={styles.link}>{t('terms.readTerms')}</Text>
              </Pressable>
            )}
            {privacy !== null && (
              <Pressable onPress={() => void Linking.openURL(privacy)} accessibilityRole="link">
                <Text style={styles.link}>{t('terms.readPrivacy')}</Text>
              </Pressable>
            )}
          </View>
        )}

        <Pressable
          style={[styles.agree, busy && styles.agreeBusy]}
          onPress={agree}
          disabled={busy}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color={c.onAccent} />
          ) : (
            <Text style={styles.agreeText}>{t('terms.agree')}</Text>
          )}
        </Pressable>

        <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button">
          <Text style={styles.later}>{t('terms.later')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 48 },
    title: { fontSize: 22, fontWeight: '700', color: c.text },
    lead: { fontSize: 14, color: c.muted, lineHeight: 22, marginTop: 10 },
    card: {
      borderRadius: 10,
      backgroundColor: c.surfaceAlt,
      padding: 16,
      marginTop: 20,
    },
    cardTitle: { fontSize: 14, fontWeight: '700', color: c.text },
    cardBody: { fontSize: 13, color: c.textBody, lineHeight: 21, marginTop: 6 },
    section: { fontSize: 14, fontWeight: '700', color: c.text, marginTop: 24, marginBottom: 10 },
    rule: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
    bullet: { marginTop: 1, marginRight: 8 },
    ruleText: { flex: 1, fontSize: 13, color: c.textBody, lineHeight: 21 },
    links: { marginTop: 24, gap: 10 },
    link: { fontSize: 13, color: c.muted, textDecorationLine: 'underline' },
    agree: {
      marginTop: 28,
      borderRadius: 10,
      backgroundColor: c.accent,
      paddingVertical: 15,
      alignItems: 'center',
    },
    agreeBusy: { opacity: 0.6 },
    agreeText: { fontSize: 15, fontWeight: '700', color: c.onAccent },
    later: { fontSize: 13, color: c.muted, textAlign: 'center', marginTop: 16 },
  });
