// 신고 - 순수 함수 (Domain). FR-38.
//
// 그룹 안에서 남이 쓴 글을 보여 주는 앱이므로 스토어가 신고 수단을 요구한다.
// Google Play 'User Generated Content': UGC는 "앱 사용자의 최소한 일부에게 보이는
// 콘텐츠"이고, 초대·인증으로 범위가 정해진 앱(학교·회사 예시)은 콘텐츠와 사용자를
// 신고할 수 있어야 한다. Apple 심사지침 1.2도 신고 수단과 제때의 응답을 요구한다.
// 두 정책 모두 비공개 그룹이라는 이유로 면제해 주지 않는다 (2026-12-18 원문 확인).
//
// 차단은 여기 없다. Google은 1:1 기능(DM·멘션)이 있을 때만 요구하고 이 앱에는 없다.
// 다만 Apple은 예외 없이 요구하므로 iOS에 내기 전에 따로 만들어야 한다.

/** 신고하는 대상 - 글 한 편인지 사람인지 */
export type ReportTarget = 'post' | 'qt' | 'user';

/**
 * 신고 사유.
 *
 * 스토어가 목록을 정해 주지는 않는다. 교회 그룹에서 실제로 일어나는 일을 추려 담았고,
 * 'other'를 마지막에 둬서 고르기 쉬운 것이 앞에 오게 했다.
 */
export const REPORT_REASONS = [
  'harassment',
  'sexual',
  'violence',
  'spam',
  'privacy',
  'false',
  'other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

/** 적어 보낼 수 있는 설명 길이. 서버도 같은 값으로 막는다 (0020) */
export const REPORT_NOTE_MAX = 500;

export interface ReportDraft {
  readonly target: ReportTarget;
  readonly targetId: string;
  /** 신고 대상 글을 쓴 사람. 사람 신고면 그 사람 */
  readonly authorId: string;
  readonly reason: ReportReason;
  readonly note: string;
}

/** 화면에 보일 말의 열쇠 - 도메인은 말을 들고 있지 않는다 */
export function reportLabelKey(reason: ReportReason): string {
  return `report.reason.${reason}`;
}

/**
 * 신고 단추를 보여 줄 자리인가.
 *
 * 내 글에는 신고가 뜨지 않는다 - 지우면 될 일이고, 제 글을 신고하는 길이 열려 있으면
 * 신고함이 쓸데없이 쌓인다. 글쓴이가 그룹을 나가 이름이 null이 된 글도 신고할 수 있지만
 * (글은 남는다), authorId 자체를 모르면 누구를 신고하는지 알 수 없어 막는다.
 *
 * 로그인하지 않은 사람('local')은 애초에 그룹 글을 볼 수 없지만, 화면이 먼저 그려지는
 * 찰나에 단추가 비치지 않도록 여기서도 막는다.
 */
export function isReportable(authorId: string | null, viewerId: string | null): boolean {
  if (authorId === null || authorId === '') return false;
  if (viewerId === null || viewerId === 'local' || viewerId === '') return false;
  return authorId !== viewerId;
}

/**
 * 보내기 전에 다듬는다.
 *
 * 모르는 사유를 'other'로 받는 이유: 사유 목록은 앱 쪽에 있어서 나중에 줄이거나 이름을
 * 바꾸면 옛 앱이 보낸 값이 서버에 닿는다. 그때 신고 자체를 버리면 정작 신고한 사람만
 * 손해를 본다 - 사유를 잃더라도 신고는 남겨야 한다.
 */
export function normalizeReport(draft: ReportDraft): ReportDraft {
  const known = (REPORT_REASONS as readonly string[]).includes(draft.reason);
  return {
    target: draft.target,
    targetId: draft.targetId,
    authorId: draft.authorId,
    reason: known ? draft.reason : 'other',
    note: draft.note.trim().slice(0, REPORT_NOTE_MAX),
  };
}
