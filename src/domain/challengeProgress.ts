// 그룹 챌린지의 진행 — 순수 함수 (Domain).
//
// 챌린지도 그룹과 같은 규칙을 쓴다: 참여한 **그 시점의 누적을 기준선으로 박고**,
// 그 뒤로 읽은 장만 센다. 오늘 들어온 사람과 어제 들어온 사람이 같은 자리에서
// 시작해야 "함께 90일"이라는 말이 참이 된다.

export interface ChallengeInput {
  targetChapters: number;
  days: number;
  /** 'YYYY-MM-DD'. 비어 있으면 오늘 시작한 것으로 본다 */
  startedOn: string;
  /** 참여한 그 시점의 누적 장수 */
  startChapters: number;
}

export interface ChallengeView {
  /** 참여한 뒤 읽은 장 (목표에서 멈춘다) */
  read: number;
  target: number;
  /** 0~1 */
  percent: number;
  /** 며칠째인가 (1부터, 기간을 넘지 않는다) */
  dayIndex: number;
  daysLeft: number;
  /** 남은 날에 맞춘 하루 몫. 다 읽었으면 0 */
  perDay: number;
  /** 오늘까지의 제 몫만큼은 읽었는가 */
  onTrack: boolean;
  done: boolean;
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function challengeProgress(
  input: ChallengeInput,
  chaptersTotal: number,
  today: string,
): ChallengeView {
  const target = Math.max(1, Math.floor(input.targetChapters));
  const days = Math.max(1, Math.floor(input.days));
  const start = input.startedOn === '' ? today : input.startedOn;

  const elapsed = Math.min(days, Math.max(0, daysBetween(start, today)));
  const dayIndex = elapsed + 1 > days ? days : elapsed + 1;
  const daysLeft = Math.max(0, days - elapsed);

  const raw = chaptersTotal - input.startChapters;
  const read = Math.min(target, Number.isFinite(raw) && raw > 0 ? raw : 0);
  const remaining = target - read;
  const done = remaining === 0;

  return {
    read,
    target,
    percent: read / target,
    dayIndex,
    daysLeft,
    // 기간이 지난 뒤에도 하루 몫을 부풀리지 않는다 — 남은 장을 그대로 보여 준다
    perDay: done ? 0 : daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining,
    onTrack: read >= (target * dayIndex) / days,
    done,
  };
}
