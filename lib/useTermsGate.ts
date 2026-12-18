/**
 * 글을 쓰는 화면이 열릴 때 약관 동의를 확인한다 (FR-38).
 *
 * **쓰기 전에 묻는다, 다 쓴 뒤가 아니라.** 기도제목을 길게 적어 놓고 나서 "동의부터
 * 하세요"를 만나면, 쓴 글이 날아갈까 겁이 난다. 화면이 열리는 순간이 묻기 좋은 때다.
 *
 * 저장할 때도 한 번 더 본다. 동의 화면에서 "나중에"를 누르고 그냥 쓸 수 있기 때문이다.
 * 어차피 서버가 막지만(0023 트리거), 서버 오류로 알게 하는 것보다는 미리 말해 주는 편이
 * 낫다.
 *
 * 글을 쓰는 세 자리(기도제목, 묵상 나누기, 그룹 만들기)가 같은 판단을 써야 하므로
 * 여기 모아 둔다.
 */

import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { canPost, needsTerms } from '../src/domain/terms';
import { useCommunityStore } from './store/communityStore';

export interface TermsGate {
  /** 글을 올릴 수 있는가. 아직 모르는 동안에는 false */
  readonly ready: boolean;
  /** 저장 직전에 부른다. 동의가 없으면 동의 화면을 열고 false를 준다 */
  readonly require: () => boolean;
}

export function useTermsGate(): TermsGate {
  const router = useRouter();
  const terms = useCommunityStore((s) => s.terms);
  const loadTerms = useCommunityStore((s) => s.loadTerms);

  useFocusEffect(
    useCallback(() => {
      void loadTerms();
    }, [loadTerms]),
  );

  // 받아 온 결과가 "동의 안 함"이면 바로 연다. 아직 모르는 동안에는 열지 않는다
  useFocusEffect(
    useCallback(() => {
      if (needsTerms(terms)) router.push('/terms');
    }, [terms, router]),
  );

  const require = useCallback((): boolean => {
    if (canPost(terms)) return true;
    router.push('/terms');
    return false;
  }, [terms, router]);

  return { ready: canPost(terms), require };
}
