// 작은 값 하나를 기기에 넣고 빼는 포트 — 실제 저장은 AsyncStorage(lib) 쪽에서 한다.
// 서비스 계층을 jest에서 돌리기 위해 저장소를 주입받게 갈라 둔 것이다.

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}
