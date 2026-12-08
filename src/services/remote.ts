// 원격 API 추상화 (Application). Supabase 직접 호출을 이 인터페이스 뒤로 숨겨
// 동기화 로직을 백엔드 비종속·테스트 가능하게 한다(가짜 서버로 단위 테스트).

import { RemoteReadingLog } from '../db/readingRepo';

/** 페이로드의 각 행은 역본(version)을 지니고 간다 — 서버의 자연 키에도 역본이 들어간다 */
export interface RemoteApi {
  /** 로컬 변경을 서버로 업서트(서버도 멱등·LWW) */
  pushReadingLogs(rows: RemoteReadingLog[]): Promise<void>;
  /** since(ISO, null=전체) 이후 변경된 서버 행을 조회 */
  pullReadingLogs(userId: string, since: string | null): Promise<RemotePullPage>;
}

/**
 * pull 한 묶음.
 *
 * `rows`는 이 앱이 아는 역본의 행만 담는다. 반면 `maxUpdatedAt`은 **걸러내기 전** 모든 행의
 * 가장 늦은 시각이다 — 커서를 이 값으로 밀어야 모르는 역본 행이 묶음 맨 끝에 있을 때
 * 같은 이력을 영원히 다시 내려받지 않는다. 건너뛴 행을 잃지 않는 장치는 커서의 키다
 * (아는 역본 목록이 넓어지면 키가 바뀌어 처음부터 다시 받는다, syncService).
 */
export interface RemotePullPage {
  rows: RemoteReadingLog[];
  maxUpdatedAt: string | null;
}
