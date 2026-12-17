// 동기화가 쓰는 공통 타입 (Infrastructure).
//
// 읽음 기록과 메모·하이라이트가 같은 규칙(LWW + dirty 보호)으로 오가므로 어느 한쪽 저장소에
// 두면 다른 쪽이 그 모듈을 알아야 한다. 둘 다 이 파일만 안다.

/** 서버로 보낸 행 한 건을 가리키는 좌표 — 보낸 그 판(updated_at)까지 함께 본다 */
export interface SyncedRow {
  id: string;
  updatedAt: string;
}

/**
 * 아직 서버에 못 보낸 행 한 건.
 *
 * id는 전송 뒤 dirty를 지울 때만 쓰고 서버로는 보내지 않는다 — 로컬 id에는 소유자가
 * 들어 있어(naturalKey 등) 서버의 자연 키와 아무 관계가 없다. 그래서 payload(row)와
 * 따로 담는다.
 */
export interface DirtyRow<T> {
  id: string;
  row: T;
}

/** 서버 행 하나를 로컬에 머지한 결과 */
export type MergeResult = 'inserted' | 'updated' | 'skipped';
