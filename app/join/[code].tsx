// 초대 링크로 들어온 자리 (bibletracker://join/ABCD23).
//
// 여기서 그룹에 바로 넣지 않는다 — 링크를 누른 사람은 아직 그룹에서 쓸 이름을
// 고르지 않았고, 링크 한 번으로 이름 없이 들어가면 남들 화면에 빈 이름이 남는다.
// 코드만 들고 참여 화면으로 넘긴다.
import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { normalizeInviteCode } from '../../src/domain/inviteCode';

export default function JoinByLinkScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = normalizeInviteCode(params.code ?? '');
  return <Redirect href={{ pathname: '/group/join', params: { code } }} />;
}
