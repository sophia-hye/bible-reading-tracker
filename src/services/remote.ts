// 원격 API 추상화 (Application). Supabase 직접 호출을 이 인터페이스 뒤로 숨겨
// 동기화 로직을 백엔드 비종속·테스트 가능하게 한다(가짜 서버로 단위 테스트).

import { RemoteReadingLog } from '../db/readingRepo';
import { RemoteChapterNote, RemoteVerseHighlight } from '../db/noteSyncRepo';
import type { DeviceSlot } from '../domain/deviceKind';
import type { PremiumGrant } from '../domain/premiumGrant';

/**
 * 서버와 오가는 창구. 엔티티마다 push/pull 한 쌍이고, 각자 제 동기화 커서를 쓴다
 * (syncService) — 메모가 실패해도 읽음 기록은 올라간 자리에 남는다.
 *
 * 읽음 기록 페이로드의 각 행은 역본(version)을 지니고 간다 — 서버의 자연 키에도 역본이
 * 들어간다. 메모·하이라이트는 반대로 역본도 회차도 키에 없다 (src/domain/note.ts).
 */
export interface RemoteApi {
  /** 로컬 변경을 서버로 업서트(서버도 멱등·LWW) */
  pushReadingLogs(rows: RemoteReadingLog[]): Promise<void>;
  /** since(ISO, null=전체) 이후 변경된 서버 행을 조회 */
  pullReadingLogs(userId: string, since: string | null): Promise<RemotePullPage<RemoteReadingLog>>;

  pushChapterNotes(rows: RemoteChapterNote[]): Promise<void>;
  pullChapterNotes(userId: string, since: string | null): Promise<RemotePullPage<RemoteChapterNote>>;

  pushVerseHighlights(rows: RemoteVerseHighlight[]): Promise<void>;
  pullVerseHighlights(
    userId: string,
    since: string | null,
  ): Promise<RemotePullPage<RemoteVerseHighlight>>;
}

/**
 * pull 한 묶음.
 *
 * `rows`는 이 앱이 쓸 수 있는 행만 담는다(읽음 기록은 아는 역본만). 반면 `maxUpdatedAt`은
 * **걸러내기 전** 모든 행의 가장 늦은 시각이다 — 커서를 이 값으로 밀어야 버린 행이 묶음 맨
 * 끝에 있을 때 같은 이력을 영원히 다시 내려받지 않는다. 건너뛴 행을 잃지 않는 장치는
 * 커서의 키다 (아는 역본 목록이 넓어지면 키가 바뀌어 처음부터 다시 받는다, syncService).
 */
/**
 * 계정 삭제 창구. RemoteApi와 **따로 둔다** — 동기화는 앱이 도는 동안 몇 번이고 부르지만
 * 이것은 한 번 부르면 계정이 사라진다. 한 인터페이스에 묶으면 동기화를 시험하는 가짜 서버
 * 모두가 "계정 삭제"를 구현해야 하고, 그 가짜 구현이 실수로 불릴 자리가 생긴다.
 */
export interface RemoteAccountApi {
  /** 부른 사람 자신의 계정을 지운다 (서버 RPC `brt_delete_account`) */
  deleteAccount(): Promise<void>;
}

/**
 * 한 계정 한 기기 창구(FR-56). RemoteApi와 따로 둔다 — 동기화를 시험하는 가짜 서버가
 * 기기 등록까지 흉내 내야 할 이유가 없다(RemoteAccountApi와 같은 이유).
 */
export interface RemoteDeviceApi {
  /** 이 기기를 제 종류 자리에 등록한다. 그 자리에 있던 기기를 돌려준다(없으면 null) */
  claimDevice(deviceId: string, kind: DeviceSlot): Promise<string | null>;
  /** 그 종류 자리에 등록된 기기. 등록이 없으면 null */
  registeredDevice(kind: DeviceSlot): Promise<string | null>;
}

/**
 * 결제 없이 준 프리미엄을 읽는다 (FR-63). 쓰기는 없다 — 부여는 서버에서만 한다.
 */
export interface RemotePremiumApi {
  /** 이 계정에 걸린 부여. 없으면 null */
  premiumGrant(): Promise<PremiumGrant | null>;
}

export interface RemotePullPage<T> {
  rows: T[];
  maxUpdatedAt: string | null;
}
