/**
 * 로그인하지 않은 이 기기의 주인.
 *
 * 읽은 기록도 설정도 이 열쇠 아래 쌓이다가, 로그인하는 순간 그 계정으로 옮겨 간다.
 * 저장소(settings)와 스토어(readingStore)가 같은 값을 알아야 하는데 서로를 import하면
 * 고리가 생기므로, 값만 여기 둔다.
 */
export const GUEST_USER = 'local';
