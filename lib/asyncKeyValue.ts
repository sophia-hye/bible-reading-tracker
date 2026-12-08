// KeyValueStore 포트의 실제 구현 — AsyncStorage.
// 서비스 계층(src/services)은 이 모듈을 모르고, 포트만 보고 돌아간다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KeyValueStore } from '../src/services/keyValue';

export const asyncKeyValue: KeyValueStore = {
  async get(key: string): Promise<string | null> {
    return AsyncStorage.getItem(key);
  },
  async set(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(key, value);
  },
};
