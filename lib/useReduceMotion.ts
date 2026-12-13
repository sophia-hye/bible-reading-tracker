// 동작 줄이기(Reduce Motion) 설정을 묻는다.
//
// 시작 화면이 두 군데(낙하 아트, 제목 번짐)에서 같은 질문을 하므로 한 곳에 모은다.
// 두 번 물어도 답은 같지만, 처리 방식이 갈리면 한쪽만 설정을 지키는 일이 생긴다.

import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * `null`은 **아직 모른다**는 뜻이다. 모르는 채로 애니메이션을 시작하면 설정을 켠 사용자에게
 * 한 번 움직였다가 멈추는 깜빡임이 보인다 — 호출부는 null 동안 기다려야 한다.
 */
export function useReduceMotion(): boolean | null {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (alive) setReduceMotion(on);
      })
      .catch(() => {
        // 물어볼 수 없으면 애니메이션을 보여 준다 — 기본 동작이다
        if (alive) setReduceMotion(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  return reduceMotion;
}
