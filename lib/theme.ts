// 테마를 화면에 이어 준다. 팔레트와 판정은 src/domain/theme.ts에 있다.

import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { colorsFor, resolveTheme, type Colors, type ThemeMode } from '../src/domain/theme';
import { useReadingStore } from './store/readingStore';

export type { Colors, ThemeMode };

/** 지금 그릴 테마 — 고른 값이 없으면 기기를 따른다 */
export function useThemeMode(): ThemeMode {
  const choice = useReadingStore((s) => s.settings.theme);
  const system = useColorScheme();
  return resolveTheme(choice, system);
}

/** 지금 테마의 색들 */
export function useColors(): Colors {
  return colorsFor(useThemeMode());
}

/**
 * 테마에 따라 달라지는 StyleSheet.
 *
 * StyleSheet.create는 모듈을 읽을 때 **한 번** 값을 박아 둔다. 그래서 색을 바꾸려면
 * 화면마다 "색을 받아 스타일을 만드는 함수"를 두고, 테마가 바뀔 때 다시 만들어야 한다.
 *
 *   const makeStyles = (c: Colors) => StyleSheet.create({ ... c.bg ... });
 *   const styles = useStyles(makeStyles);
 *
 * 같은 테마에서는 다시 만들지 않는다(useMemo) - 스타일이 매번 새 객체가 되면 그것을
 * 받는 자식들이 통째로 다시 그려진다.
 */
export function useStyles<T>(factory: (colors: Colors) => T): T {
  const colors = useColors();
  return useMemo(() => factory(colors), [factory, colors]);
}
