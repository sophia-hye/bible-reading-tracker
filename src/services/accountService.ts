// 회원 탈퇴 (Application). 서버·로컬·세션을 정해진 순서로 지운다.
//
// Apple 심사 가이드라인 5.1.1(v)는 계정을 만들 수 있는 앱에 **앱 안에서의 계정 삭제**를
// 요구한다. 개인정보처리방침의 "삭제 요구권"도 이 경로로 처리한다.
//
// 포트로 받는 이유: 실제 삭제는 네트워크와 SQLite를 타는데, 지켜야 할 것은 "어느 것을
// 먼저 지우는가"와 "어디서 멈추는가"뿐이다. 그 둘만 가짜로 시험한다.

/** 탈퇴가 손대는 세 곳 */
export interface DeleteAccountPorts {
  /** 서버 계정 삭제. 설정이 없는 빌드에서는 null */
  remote: { deleteAccount(): Promise<void> } | null;
  /** 이 기기에 남은 그 사용자의 기록 삭제 (어느 사용자인지는 호출부가 묶어 넘긴다) */
  deleteLocal: () => void;
  /** 세션 종료 */
  signOut: () => Promise<void>;
}

/**
 * 계정을 지운다. 서버 → 로컬 → 세션 순서다.
 *
 * **서버가 먼저인 이유**: 로컬을 먼저 지우고 서버 호출이 실패하면 계정은 서버에 그대로
 * 남아 있는데 기기의 기록만 사라진다. 다시 로그인하면 서버 것이 내려오지만, 올리지 못한
 * 변경은 그 사이에 영영 없어진다. 그래서 서버가 거절하면 **아무것도 지우지 않고** 멈춘다.
 *
 * **로그아웃 실패는 삼킨다**: 계정이 이미 사라진 뒤라 세션은 어차피 무효다. 여기서 오류를
 * 올리면 화면이 "실패"를 보여 주고 사용자가 다시 누르는데, 두 번째 호출은 계정이 없어
 * 또 실패한다 — 지워졌는데 지워지지 않은 것처럼 보이는 상태가 가장 나쁘다.
 */
export async function deleteAccount(ports: DeleteAccountPorts): Promise<void> {
  if (ports.remote === null) {
    throw new Error('서버 설정이 없어 계정을 지울 수 없습니다.');
  }

  await ports.remote.deleteAccount();
  ports.deleteLocal();

  try {
    await ports.signOut();
  } catch (error) {
    console.warn('계정은 삭제됐지만 세션을 끊지 못했습니다:', error);
  }
}
