// 테스트용 메모리 저장소. 읽기·쓰기 실패를 흉내 낼 수 있다.

import { KeyValueStore } from '../keyValue';

export function createMemoryStore(
  seed: Record<string, string> = {},
): KeyValueStore & { failReads(): void; failWrites(): void; raw(): Record<string, string> } {
  const data = new Map<string, string>(Object.entries(seed));
  let readsFail = false;
  let writesFail = false;

  return {
    async get(key: string): Promise<string | null> {
      if (readsFail) throw new Error('read failed');
      return data.get(key) ?? null;
    },
    async set(key: string, value: string): Promise<void> {
      if (writesFail) throw new Error('write failed');
      data.set(key, value);
    },
    failReads(): void {
      readsFail = true;
    },
    failWrites(): void {
      writesFail = true;
    },
    raw(): Record<string, string> {
      return Object.fromEntries(data);
    },
  };
}
