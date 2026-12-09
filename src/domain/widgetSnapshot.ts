// 홈 위젯에 밀어 넣을 값 — 순수 함수 (Domain). FR-25.
//
// 위젯은 격리된 런타임에서 돌고 훅·비동기를 쓸 수 없다. 위젯 안에서는 DB를 읽지도,
// 번역표를 들추지도, 값이 이상할 때 되돌리지도 못한다. 그래서 숫자는 여기서 다듬고
// 글자는 앱이 지금 언어로 만들어 넘긴다 — 위젯은 받은 것을 그리기만 한다.
//
// 숫자를 여기서 막는 이유: NaN 하나가 넘어가면 사용자 홈 화면에 빈 칸이 박히고,
// 위젯에는 오류를 알릴 자리도, 사용자가 고칠 방법도 없다.

/** 위젯이 읽을 값 한 벌 */
export interface WidgetSnapshot {
  /** 0~100 정수 */
  percent: number;
  /** 0이면 보여 줄 진도가 없다 — 위젯이 숫자 대신 emptyLabel을 띄운다 */
  totalChapters: number;
  /** 위젯 제목 */
  title: string;
  /** 진도 한 줄 ("300 / 1189장") */
  countLabel: string;
  /** 연속 기록 한 줄. 빈 문자열이면 위젯이 그 줄을 숨긴다 */
  streakLabel: string;
  /** 오늘의 읽기 한 줄. 빈 문자열이면 위젯이 그 줄을 숨긴다 */
  todayLabel: string;
  /** 진도가 없을 때 대신 띄우는 안내 */
  emptyLabel: string;
}

/** 위젯 글자 폭 — 작은 위젯 한 줄에 들어가는 만큼 */
const LABEL_MAX = 40;

/** 아무 값도 못 믿을 때의 바닥값. 빌드 시점 초기 props로도 쓰인다 */
export const WIDGET_DEFAULT: WidgetSnapshot = {
  percent: 0,
  totalChapters: 0,
  title: '',
  countLabel: '',
  streakLabel: '',
  todayLabel: '',
  emptyLabel: '',
};

function count(value: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.floor(value));
}

function text(value: string): string {
  if (typeof value !== 'string') return '';
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > LABEL_MAX ? line.slice(0, LABEL_MAX) : line;
}

/** 제목과 안내만 남은 빈 상태. 숫자를 못 믿을 때도 이 모습으로 보낸다 */
export function emptyWidget(labels: { title: string; emptyLabel: string }): WidgetSnapshot {
  return {
    ...WIDGET_DEFAULT,
    title: text(labels.title),
    emptyLabel: text(labels.emptyLabel),
  };
}

export function widgetSnapshot(input: {
  readChapters: number;
  totalChapters: number;
  streak: number;
  title: string;
  /** 다듬은 진도 숫자로 만드는 한 줄 — 읽은 장이 전체를 넘지 않도록 여기서 가둔 값을 받는다 */
  countLabel: (readChapters: number, totalChapters: number) => string;
  streakLabel: (streak: number) => string;
  todayLabel: string;
  emptyLabel: string;
}): WidgetSnapshot {
  const empty = emptyWidget(input);
  const total = count(input.totalChapters);
  const read = count(input.readChapters);
  const streak = count(input.streak);
  if (total === null || read === null || streak === null || total === 0) return empty;

  // 누적 기록이 섞여 들어오면 막대가 화면을 넘는다 — 현재 회차 진도로 가둔다
  const capped = Math.min(read, total);

  return {
    ...empty,
    percent: Math.round((capped / total) * 100),
    totalChapters: total,
    countLabel: text(safeLabel(() => input.countLabel(capped, total))),
    // 0일째는 줄을 비워 둔다 — "연속 0일"은 알려 줄 것이 없는 줄이다
    streakLabel: streak > 0 ? text(safeLabel(() => input.streakLabel(streak))) : '',
    todayLabel: text(input.todayLabel),
  };
}

/** 글자를 만드는 쪽이 터져도 위젯은 살아 있어야 한다 — 그 줄만 비운다 */
function safeLabel(make: () => string): string {
  try {
    return make();
  } catch {
    return '';
  }
}
