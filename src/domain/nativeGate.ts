// 네이티브 모듈이 없는 빌드(Expo Go)에서 "불러오기"를 어떻게 다룰지 정하는 규칙.
//
// 왜 try/catch로 부족한가: Metro의 require는 모듈 수준에서 던진 예외를 먼저
// ErrorUtils.reportFatalError로 보고하고(개발 중에는 빨간 화면), 호출부에는 undefined를
// 돌려준다. 그래서 감싸 놓은 catch는 "모듈 없음"이 아니라 "undefined의 속성 읽기"를 보게
// 되고, 사용자는 이미 빨간 화면을 본 뒤다. 유일한 해결은 **없으면 아예 부르지 않는 것**이다.
//
// 모듈이 있는지 묻는 일(TurboModuleRegistry.get, requireOptionalNativeModule)은 플랫폼에
// 닿으므로 호출부에 맡기고, 여기서는 그 답을 받아 판단만 한다.

import { objectParticle } from './koreanParticle';

export interface GateOptions<T> {
  /** 네이티브 모듈이 이 빌드에 실려 있는가 */
  available: boolean;
  /** 사람이 읽을 기능 이름 — 경고 문구에 들어간다 */
  label: string;
  /** 실제로 불러오는 일. available이 false면 호출되지 않는다 */
  load: () => T | undefined;
  warn: (message: string, detail?: unknown) => void;
}

/**
 * 네이티브 모듈이 있을 때만 불러온다. 없거나 불러오다 실패하면 null — 그 기능만 빠지고
 * 화면은 그대로 뜬다.
 */
export function gateLoad<T>({ available, label, load, warn }: GateOptions<T>): T | null {
  if (!available) {
    warn(`${label}${objectParticle(label)} 쓸 수 없습니다(개발 빌드가 필요합니다).`);
    return null;
  }

  try {
    const loaded = load();
    // undefined를 그대로 넘기면 호출부가 `undefined.default`를 읽어 두 번째 오류를 만든다
    return loaded ?? null;
  } catch (error) {
    warn(`${label}${objectParticle(label)} 불러오지 못했습니다.`, error);
    return null;
  }
}
