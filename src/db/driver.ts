// SQLite 드라이버 추상화 (Infrastructure).
// 동일 인터페이스로 테스트(node:sqlite)와 프로덕션(expo-sqlite)을 교체한다.
// 모든 쿼리는 파라미터 바인딩(?)을 사용 — 문자열 보간 금지(인젝션 방지).

export type SqlValue = string | number | null;

export interface SqliteDriver {
  /** 다중 문장(DDL) 실행 */
  exec(sql: string): void;
  /** 단일 쓰기 문장 */
  run(sql: string, params?: SqlValue[]): void;
  /** 여러 행 조회 */
  all<T>(sql: string, params?: SqlValue[]): T[];
  /** 단일 행 조회 (없으면 undefined) */
  get<T>(sql: string, params?: SqlValue[]): T | undefined;
}

/**
 * 여러 쓰기를 한 트랜잭션으로 묶는다. 실패하면 되돌린다.
 * 장 단위 체크처럼 절 행을 수십 개 쓰는 경로와 스키마 이전처럼 사용자 기록을 옮기는 경로에서
 * 중간 상태가 남지 않게 한다. SQLite는 DDL도 트랜잭션에 들어간다.
 */
export function withTransaction<T>(driver: SqliteDriver, fn: () => T): T {
  driver.exec('BEGIN');
  try {
    const result = fn();
    driver.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      driver.exec('ROLLBACK');
    } catch {
      // 롤백 자체가 실패해도 원래 원인을 가리지 않는다 (예: 연결이 이미 끊긴 경우)
    }
    throw error;
  }
}
