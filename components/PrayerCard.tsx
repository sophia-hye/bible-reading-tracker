// 기도제목 한 장 (FR-33).
//
// 올린 사람·시각, 본문, 중보 수, 그리고 중보 버튼. 응답됐으면 표시가 붙고, 기간을 정한
// 글이면 언제까지 목록에 있는지 적는다 — 어느 날 갑자기 사라진 것처럼 보이지 않도록.

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocale, useT } from '../lib/i18n';
import { useColors, useStyles, type Colors } from '../lib/theme';
import { formatDay, formatWhen } from '../src/domain/clockText';
import type { PostSummary } from '../src/domain/post';

interface Props {
  readonly post: PostSummary;
  /** 내가 올린 글이면 응답 표시와 지우기를 할 수 있다 */
  readonly mine: boolean;
  readonly onPray: (on: boolean) => void;
  /**
   * 점 세 개를 눌렀을 때. 내 글이면 응답 표시·지우기가, 남의 글이면 신고가 뜬다
   * (FR-38 - 스토어가 앱 안의 신고 수단을 요구한다).
   */
  readonly onMenu?: () => void;
}

export function PrayerCard({ post, mine, onPray, onMenu }: Props) {
  const styles = useStyles(makeStyles);
  const c = useColors();
  const t = useT();
  const locale = useLocale();

  const answered = post.answeredOn !== null;
  const author = post.authorNickname ?? t('comm.prayerAuthorLeft');

  return (
    <View style={[styles.card, answered && styles.cardAnswered]}>
      <View style={styles.head}>
        <Text style={styles.author} numberOfLines={1}>
          {author}
          {mine ? ` · ${t('comm.prayerMine')}` : ''}
        </Text>
        {answered ? (
          <View style={styles.badge}>
            <Ionicons name="checkmark-circle" size={13} color={c.onAccent} />
            <Text style={styles.badgeText}>{t('comm.prayerAnswered')}</Text>
          </View>
        ) : null}
        {onMenu !== undefined ? (
          <Pressable
            onPress={onMenu}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={mine ? t('comm.prayerDelete') : t('report.titleContent')}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={c.muted} />
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.body}>{post.body}</Text>

      <View style={styles.foot}>
        <Text style={styles.count}>
          {post.prayCount > 0 ? t('comm.prayCount', { n: post.prayCount }) : t('comm.prayNone')}
        </Text>
        <Pressable
          style={[styles.pray, post.iPrayed && styles.prayOn]}
          onPress={() => onPray(!post.iPrayed)}
          accessibilityRole="button"
          accessibilityState={{ selected: post.iPrayed }}
        >
          <Ionicons
            name={post.iPrayed ? 'heart' : 'heart-outline'}
            size={14}
            color={post.iPrayed ? c.onAccent : c.accent}
          />
          <Text style={[styles.prayText, post.iPrayed && styles.prayTextOn]}>
            {post.iPrayed ? t('comm.prayDone') : t('comm.pray')}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.when}>
        {formatWhen(new Date(post.createdAt), locale)}
        {post.expiresOn !== null
          ? ` · ${t('comm.prayerUntil', { date: formatDay(new Date(`${post.expiresOn}T00:00:00Z`), locale) })}`
          : ''}
      </Text>
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      padding: 16,
      marginBottom: 10,
    },
    // 응답된 글은 테두리로만 구별한다 — 바탕을 바꾸면 목록이 얼룩덜룩해진다
    cardAnswered: { borderColor: c.accent },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    author: { flex: 1, fontSize: 13, fontWeight: '600', color: c.textSoft },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: c.accent,
      borderRadius: 10,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    badgeText: { fontSize: 11, fontWeight: '700', color: c.onAccent },
    body: { fontSize: 15, lineHeight: 23, color: c.textBody, marginTop: 10 },
    foot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
    },
    count: { flex: 1, fontSize: 12, color: c.muted },
    pray: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderWidth: 1,
      borderColor: c.accent,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    prayOn: { backgroundColor: c.accent },
    prayText: { fontSize: 12, fontWeight: '700', color: c.accent },
    prayTextOn: { color: c.onAccent },
    when: { fontSize: 11, color: c.faint, marginTop: 10 },
  });
