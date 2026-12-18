// 원격 API 추상화 (Application). Supabase 직접 호출을 이 인터페이스 뒤로 숨겨
// 동기화 로직을 백엔드 비종속·테스트 가능하게 한다(가짜 서버로 단위 테스트).

import { RemoteReadingLog } from '../db/readingRepo';
import { RemoteChapterNote, RemoteVerseHighlight } from '../db/noteSyncRepo';
import { RemoteQtEntry } from '../db/qtSyncRepo';
import type { DeviceSlot } from '../domain/deviceKind';
import type { PremiumGrant } from '../domain/premiumGrant';
import type { GroupMemberStat } from '../domain/groupProgress';
import type { PostSummary } from '../domain/post';
import type { ReportDraft, ReportTarget } from '../domain/report';
import type { TermsState } from '../domain/terms';
import type { SharedQt } from '../domain/sharedQt';
import type { ReadingStat } from '../domain/readingStat';
import type {
  ChallengeSummary,
  CreateChallengeInput,
  CreateGroupInput,
  GroupSummary,
} from '../domain/group';

/**
 * 서버와 오가는 창구. 엔티티마다 push/pull 한 쌍이고, 각자 제 동기화 커서를 쓴다
 * (syncService) — 메모가 실패해도 읽음 기록은 올라간 자리에 남는다.
 *
 * 읽음 기록 페이로드의 각 행은 역본(version)을 지니고 간다 — 서버의 자연 키에도 역본이
 * 들어간다. 메모·하이라이트는 반대로 역본도 회차도 키에 없다 (src/domain/note.ts).
 */
/**
 * 그룹에 나누는 QT의 칸들 — 날짜와 그룹은 따로 받는다.
 *
 * QtFields를 그대로 쓰지 않는 이유: 나눌 때는 sharedGroupId가 필요 없고, 개인 표의
 * 모양이 바뀌어도 나누는 창구가 따라 바뀌면 안 된다.
 */
export interface SharedQtFields {
  verseRef: string;
  title: string;
  summary: string;
  /** 질문하기 - 묵상 앞에 온다 */
  question: string;
  /** 묵상 */
  body: string;
  application: string;
  prayer: string;
}

export interface RemoteApi {
  /** 로컬 변경을 서버로 업서트(서버도 멱등·LWW) */
  pushReadingLogs(rows: RemoteReadingLog[]): Promise<void>;
  /** since(ISO, null=전체) 이후 변경된 서버 행을 조회 */
  pullReadingLogs(userId: string, since: string | null): Promise<RemotePullPage<RemoteReadingLog>>;

  /** QT는 역본도 회차도 가리지 않는다 — 키는 (user_id, qt_on) 하나다 (src/domain/qt.ts) */
  pushQtEntries(rows: RemoteQtEntry[]): Promise<void>;
  pullQtEntries(userId: string, since: string | null): Promise<RemotePullPage<RemoteQtEntry>>;
  pushChapterNotes(rows: RemoteChapterNote[]): Promise<void>;
  pullChapterNotes(
    userId: string,
    since: string | null,
  ): Promise<RemotePullPage<RemoteChapterNote>>;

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
 * 한 계정의 설정. `settings`는 날것이다 — 이 앱이 모르는 열쇠가 섞여 있을 수 있고,
 * 거르는 일은 받는 쪽이 한다 (lib/settingsSync.ts의 SYNCED_FIELDS).
 */
export interface RemoteUserSettings {
  userId: string;
  settings: Record<string, unknown>;
  updatedAt: string;
}

/**
 * 설정 창구. RemoteApi와 **따로 둔다** — 설정은 계정마다 한 행이라 커서도 묶음 전송도
 * 없고, 동기화를 시험하는 가짜 서버가 쓰지 않는 두 함수를 모두 구현해야 할 이유가 없다.
 */
export interface RemoteSettingsApi {
  /** 이 계정의 설정. 아직 올린 적이 없으면 null */
  pullUserSettings(userId: string): Promise<RemoteUserSettings | null>;
  pushUserSettings(row: RemoteUserSettings): Promise<void>;
}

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

/**
 * 함께 읽는 그룹 창구 (FR-69·70·71). RemoteApi와 따로 둔다 — 동기화를 시험하는
 * 가짜 서버가 그룹까지 흉내 낼 이유가 없다(RemoteAccountApi와 같은 이유).
 *
 * 만들기·참여·떠나기는 모두 RPC다. 그룹은 멤버가 아닌 사람에게 보이지 않으므로
 * (RLS) 코드로 들어가는 길이 표 조회로는 아예 열리지 않고, 초대 코드를 고르는
 * 쪽도 서버여야 남의 코드를 미리 심어 두고 기다리는 일이 없다.
 */
export interface RemoteCommunityApi {
  /** 내 요약을 올린다 — 남이 보는 것은 이 넷뿐이다 */
  pushReadingStat(stat: ReadingStat): Promise<void>;
  /** 내가 속한 그룹들 (멤버 수·진행 합계까지) */
  myGroups(): Promise<GroupSummary[]>;
  /** 그룹 멤버와 각자의 요약. 멤버가 아니면 오류 */
  groupMembers(groupId: string): Promise<GroupMemberStat[]>;
  /** 그룹을 만든다. 만든 그룹의 id */
  createGroup(input: CreateGroupInput): Promise<string>;
  /** 초대 코드로 들어간다. 들어간 그룹의 id */
  joinGroup(code: string, nickname: string): Promise<string>;
  leaveGroup(groupId: string): Promise<void>;
  groupChallenges(groupId: string): Promise<ChallengeSummary[]>;
  createChallenge(input: CreateChallengeInput): Promise<string>;
  joinChallenge(challengeId: string): Promise<void>;

  // ── 기도제목 (FR-33) ──

  /**
   * 그룹의 기도제목. 멤버가 아니면 오류.
   * 기본으로는 만료된 글을 빼고 준다 — 만료일 당일까지는 들어 있다.
   */
  groupPosts(groupId: string, includeArchived?: boolean): Promise<PostSummary[]>;
  /** 기도제목을 올린다. 만료일은 앱이 계산해 넘긴다(null이면 안 사라짐). 올린 글의 id */
  createPost(groupId: string, body: string, expiresOn: string | null): Promise<string>;
  /**
   * QT를 그룹에 올린다. 돌려주는 값은 글 id.
   *
   * createPost와 따로 둔 이유는 0017_qt.sql에 적어 두었다 — QT에는 만료일이 없고 길이
   * 상한도 다르다. 같은 날 다시 나누면 앞 글을 고친다(하루 한 편, src/domain/qt.ts).
   */
  shareQt(groupId: string, fields: SharedQtFields, qtOn: string): Promise<string>;
  /**
   * 그룹에 올라온 QT를 읽는다. 최근 묵상 날짜 차례.
   *
   * 중보 수를 세지 않고 만료일도 보지 않는다 - 묵상은 기도를 부탁하는 글이 아니고
   * 사라질 글도 아니다(0017_qt.sql의 brt_group_qt).
   */
  groupQt(groupId: string): Promise<SharedQt[]>;
  /** 중보를 켜고 끈다. 돌려주는 값은 서버가 다시 센 중보 수 */
  pray(postId: string, on: boolean): Promise<number>;
  /** 응답됨을 켜고 끈다. 올린 사람만 할 수 있다 */
  answerPost(postId: string, answered: boolean): Promise<void>;
  /** 올린 사람 또는 방장이 지운다 */
  deletePost(postId: string): Promise<void>;
  /**
   * 신고를 넣는다 (FR-38). 같은 것을 거듭 신고하면 사유만 새로 쓰인다.
   *
   * 신고한 뒤 돌려받는 것이 없다 - 처리 상태는 신고한 사람에게도 보여 주지 않는다.
   * 신고 내용에는 "누가 누구를 무엇 때문에"가 들어 있어 열어 주면 그 자체가 사생활
   * 문제가 되기 때문이다(0020_report.sql).
   */
  reportContent(draft: ReportDraft): Promise<void>;
  /**
   * 차단하거나 푼다 (FR-38). 차단은 양쪽을 끊는다 - 서버가 목록에서 걸러 낸다.
   *
   * 같은 그룹 사람만 차단할 수 있다(0021). 차단한 뒤 그룹을 나가도 차단은 남는다 -
   * 다시 들어왔을 때 풀려 있으면 안 된다.
   */
  setBlock(userId: string, on: boolean): Promise<void>;
  /** 내가 차단한 사람들. 나를 차단한 사람은 주지 않는다 */
  myBlocks(): Promise<BlockedPerson[]>;
  /**
   * 신고를 거둔다 (FR-38). 잘못 눌렀거나 오해였던 신고를 되돌리는 길이다.
   *
   * 거두면 그 글이 다시 보인다 - 신고한 글은 서버가 걸러 내고 있기 때문이다(0022).
   */
  withdrawReport(target: ReportTarget, targetId: string): Promise<void>;
  /** 내가 신고한 것들. 거두려면 목록이 있어야 한다 - 그 글은 이미 감춰져 있다 */
  myReports(): Promise<ReportedItem[]>;
  /** 약관에 동의한다 (FR-38). 판 번호를 함께 남긴다 */
  acceptTerms(version: string): Promise<void>;
  /** 어느 판에 동의했는가. 동의한 적이 없으면 version이 null */
  termsState(): Promise<TermsState>;
}

/** 신고 목록 한 줄. 본문은 신고 당시의 사본이다 */
export interface ReportedItem {
  readonly target: ReportTarget;
  readonly targetId: string;
  readonly reason: string;
  readonly note: string;
  /** 신고 당시의 본문. 사람 신고면 비어 있다 */
  readonly snapshot: string;
  /** 같은 그룹에 더는 없으면 null */
  readonly authorNickname: string | null;
  readonly reportedAt: string;
}

/** 차단 목록 한 줄 */
export interface BlockedPerson {
  readonly userId: string;
  /** 같은 그룹에 더는 없으면 null */
  readonly nickname: string | null;
  readonly blockedAt: string;
}

export interface RemotePullPage<T> {
  rows: T[];
  maxUpdatedAt: string | null;
}
