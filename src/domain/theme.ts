// 테마 — 색 팔레트와 테마 판정 (Domain). 순수 함수·순수 값이라 테스트로 잴 수 있다.
//
// 색을 화면마다 직접 적어 두면 어두운 테마를 넣을 길이 없다. 이름으로 부르고, 이름마다
// 두 값을 둔다. 어느 값을 쓸지는 resolveTheme이 정한다.
//
// 값은 테스트가 지킨다(theme.test.ts) - 이름이 한쪽에만 있거나, 글자가 바탕에서 안
// 읽히거나, 이름만 dark이고 값은 밝은 채로 남는 일을 막는다.

/** 사용자가 고를 수 있는 것 */
export const THEME_CHOICES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** 실제로 그릴 테마 */
export type ThemeMode = 'light' | 'dark';

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === 'string' && (THEME_CHOICES as readonly string[]).includes(value);
}

/**
 * 무엇으로 그릴지 정한다.
 *
 * 고른 것이 있으면 기기와 무관하게 그것을 따른다 - 밤에 읽는 사람은 기기가 밝아도
 * 어둡게 두고 싶어 한다.
 *
 * 기기가 아직 알려 주지 않았으면(첫 그림에서 null이 온다) 밝게 둔다. 어둡게 깜빡였다
 * 밝아지는 쪽이 더 거슬린다.
 */
export function resolveTheme(choice: ThemeChoice, system: ThemeMode | null | undefined): ThemeMode {
  if (choice === 'light' || choice === 'dark') return choice;
  return system === 'dark' ? 'dark' : 'light';
}

/** 색 이름들 — 두 팔레트가 똑같이 갖춰야 하는 것 */
export const COLOR_KEYS = [
  'bg',
  'surface',
  'surfaceAlt',
  'border',
  'borderStrong',
  'text',
  'textSoft',
  'textBody',
  'muted',
  'faint',
  'dim',
  'accent',
  'accentSoft',
  'accentBg',
  'accentDeep',
  'warn',
  'onAccent',
  'onDark',
  'darkCard',
  'darkCardLine',
  'highlightYellow',
  'highlightGreen',
  'highlightBlue',
  'highlightPink',
] as const;

export type ColorKey = (typeof COLOR_KEYS)[number];
export type Colors = Readonly<Record<ColorKey, string>>;

/** 밝은 테마 — 지금까지 화면마다 적혀 있던 값들을 이름으로 모은 것 */
export const LIGHT: Colors = {
  bg: '#FAF9F6',
  surface: '#FFFFFF',
  surfaceAlt: '#EEECE6',
  border: '#ECEAE4',
  borderStrong: '#DAD7D0',
  text: '#111111',
  textSoft: '#222222',
  textBody: '#333333',
  muted: '#8A8780',
  // 쓰던 값(#A8A59E)은 바탕에서 2.34:1로, 큰 글자 기준(3:1)에도 못 미쳤다. 가장 작은
  // 글자에 쓰이는 색이라 읽히지 않는 쪽이 더 큰 문제여서 눈에 띄지 않을 만큼만 낮췄다
  faint: '#949088',
  dim: '#C4C0B8',
  accent: '#B91C1C',
  accentSoft: '#B23B3B',
  accentBg: '#FDECEC',
  accentDeep: '#7F1D1D',
  warn: '#B45309',
  onAccent: '#FFFFFF',
  onDark: '#FFFFFF',
  darkCard: '#1A1A1A',
  darkCardLine: '#2E2E2E',
  highlightYellow: '#FFF3BF',
  highlightGreen: '#D8F3DC',
  highlightBlue: '#D7E9FB',
  highlightPink: '#FCE1EC',
};

/**
 * 어두운 테마.
 *
 * 검정이 아니라 따뜻한 숯빛이다. 밝은 쪽이 종이빛(#FAF9F6)이므로 그 결을 잇는다 -
 * 순검정으로 뒤집으면 같은 앱으로 보이지 않는다.
 *
 * 강조색은 밝은 쪽보다 연하다. 짙은 붉은색은 어두운 바탕에서 묻혀 읽히지 않는다.
 * 하이라이트도 어두운 값으로 바꾼다 - 밝은 노랑 위에 밝은 글자를 얹으면 말씀이 사라진다.
 */
export const DARK: Colors = {
  bg: '#141311',
  // 밝은 쪽의 명도 서열을 그대로 옮긴다: 카드(surface)는 바탕보다 도드라지고, 칸이나
  // 띠(surfaceAlt)는 그 사이에 놓인다. 뒤집으면 고른 칸이 안 고른 칸보다 어두워져
  // 무엇을 고른 것인지 거꾸로 보인다
  surface: '#282420',
  surfaceAlt: '#1D1B17',
  border: '#332F2A',
  borderStrong: '#46413A',
  text: '#F3F1EB',
  textSoft: '#E4E1DA',
  textBody: '#D2CEC6',
  muted: '#A6A199',
  faint: '#948F87',
  dim: '#6B665E',
  accent: '#F58E8E',
  accentSoft: '#E79A9A',
  accentBg: '#3A2020',
  accentDeep: '#FBB4B4',
  warn: '#E8A33C',
  onAccent: '#1A1310',
  onDark: '#F3F1EB',
  // 검은 카드는 두 테마 모두에서 가장 어둡다 - 어두운 테마에서도 "검은 카드"로 남아야
  // 홈과 공유 카드가 같은 물건으로 보인다
  darkCard: '#0D0C0A',
  darkCardLine: '#232120',
  highlightYellow: '#4E431D',
  highlightGreen: '#213F2C',
  highlightBlue: '#1E3451',
  highlightPink: '#452339',
};

export function colorsFor(mode: ThemeMode): Colors {
  return mode === 'dark' ? DARK : LIGHT;
}
