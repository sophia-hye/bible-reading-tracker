// On-device database singleton: opens expo-sqlite once and initializes the schema.

import { SqliteDriver } from '../../src/db/driver';
import { initSchema } from '../../src/db/schema';
import { createExpoSqliteDriver } from './expoSqliteDriver';

export const USER = 'local';

let driver: SqliteDriver | null = null;

export function getDriver(): SqliteDriver {
  if (!driver) {
    // 스키마 준비가 끝난 뒤에 캐시한다 — 이전(마이그레이션)이 실패한 핸들을 물고 있으면
    // 이번 실행 내내 인덱스도 없고 기록도 못 읽는 DB를 계속 돌려주게 된다
    const opened = createExpoSqliteDriver();
    initSchema(opened);
    driver = opened;
  }
  return driver;
}
