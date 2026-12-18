import {
  COLOR_KEYS,
  DARK,
  LIGHT,
  THEME_CHOICES,
  colorsFor,
  isThemeChoice,
  resolveTheme,
} from './theme';

/** #RRGGBB → 0(검정)~1(흰색). WCAG 상대 휘도 */
function luminance(hex: string): number {
  const channel = (from: number) => {
    const v = parseInt(hex.slice(from, from + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

describe('isThemeChoice', () => {
  it('아는 값만 받는다', () => {
    for (const choice of THEME_CHOICES) expect(isThemeChoice(choice)).toBe(true);
  });

  it('모르는 값은 물리친다', () => {
    // 저장된 설정이 손상되거나 옛 판에서 올라온 값이 섞여 들어올 수 있다
    expect(isThemeChoice('sepia')).toBe(false);
    expect(isThemeChoice('')).toBe(false);
    expect(isThemeChoice(null)).toBe(false);
    expect(isThemeChoice(undefined)).toBe(false);
    expect(isThemeChoice(1)).toBe(false);
  });
});

describe('resolveTheme', () => {
  it('고른 것이 있으면 기기와 무관하게 그것을 따른다', () => {
    // 밤에 읽는 사람은 기기가 밝아도 어둡게 두고 싶어 한다
    expect(resolveTheme('dark', 'light')).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
  });

  it('system이면 기기를 따른다', () => {
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('system', 'light')).toBe('light');
  });

  it('기기가 알려 주지 않으면 밝게 둔다', () => {
    // 첫 그림을 그릴 때 null이 온다. 어둡게 깜빡였다 밝아지는 쪽이 더 거슬린다
    expect(resolveTheme('system', null)).toBe('light');
    expect(resolveTheme('system', undefined)).toBe('light');
  });

  it('고른 것이 모르는 값이어도 멈추지 않는다', () => {
    expect(resolveTheme('sepia' as never, 'dark')).toBe('dark');
  });
});

describe('colorsFor', () => {
  it('두 팔레트를 돌려준다', () => {
    expect(colorsFor('light')).toBe(LIGHT);
    expect(colorsFor('dark')).toBe(DARK);
  });
});

describe('팔레트', () => {
  it('두 팔레트의 이름이 똑같다', () => {
    // 한쪽에만 있는 이름은 반대 테마에서 undefined가 되어 색이 통째로 빠진다
    expect(Object.keys(LIGHT).sort()).toEqual(Object.keys(DARK).sort());
    expect(Object.keys(LIGHT).sort()).toEqual([...COLOR_KEYS].sort());
  });

  it('모든 값이 #RRGGBB다', () => {
    for (const palette of [LIGHT, DARK]) {
      for (const [key, value] of Object.entries(palette)) {
        expect(`${key}:${value}`).toMatch(/^[a-zA-Z]+:#[0-9A-F]{6}$/);
      }
    }
  });

  it('어두운 쪽의 바탕이 실제로 어둡다', () => {
    // 이름만 dark이고 값은 밝은 채로 남는 실수를 막는다
    expect(luminance(DARK.bg)).toBeLessThan(0.1);
    expect(luminance(LIGHT.bg)).toBeGreaterThan(0.8);
  });

  it('본문 글자가 바탕에서 읽힌다 (WCAG AA 4.5:1)', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.text, palette.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.textBody, palette.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.text, palette.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('작은 보조 글자도 큰 글자 기준(3:1)은 넘는다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.muted, palette.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(palette.faint, palette.bg)).toBeGreaterThanOrEqual(3);
    }
  });

  it('강조색이 바탕에서 보인다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.accent, palette.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(palette.accent, palette.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it('강조색 위의 글자가 읽힌다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.onAccent, palette.accent)).toBeGreaterThanOrEqual(3);
    }
  });

  it('하이라이트 위에서 본문이 읽힌다', () => {
    // 색칠한 구절도 읽혀야 한다 - 밝은 노랑 위에 흰 글자가 놓이면 말씀이 사라진다
    for (const palette of [LIGHT, DARK]) {
      for (const fill of [
        palette.highlightYellow,
        palette.highlightGreen,
        palette.highlightBlue,
        palette.highlightPink,
      ]) {
        expect(contrast(palette.text, fill)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('고른 칸이 띠보다 도드라진다', () => {
    // 세그먼트는 띠(surfaceAlt) 위에 고른 칸(surface)을 얹는다. 어두운 테마에서 이 서열이
    // 뒤집히면 고른 칸이 더 어두워져, 무엇을 고른 것인지 거꾸로 보인다
    for (const palette of [LIGHT, DARK]) {
      expect(luminance(palette.surface)).toBeGreaterThan(luminance(palette.surfaceAlt));
    }
  });

  it('칸 위에서도 글자가 읽힌다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.text, palette.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('어두운 카드는 두 테마 모두에서 가장 어둡다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(luminance(palette.darkCard)).toBeLessThan(luminance(palette.bg));
      expect(luminance(palette.darkCard)).toBeLessThan(luminance(palette.surface));
    }
  });

  it('어두운 카드 위에서 글자가 읽힌다', () => {
    // 두 테마 모두에서 darkCard는 어둡다(홈의 검은 카드, 배지, 공유 카드). 그 위의 글자는
    // 테마를 따라 뒤집히면 안 된다 - onAccent를 잘못 쓰면 어두운 테마에서 글자가 사라진다
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.onDark, palette.darkCard)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.muted, palette.darkCard)).toBeGreaterThanOrEqual(3);
      expect(contrast(palette.faint, palette.darkCard)).toBeGreaterThanOrEqual(3);
      // 카드 위의 선은 카드와 구별되되 글자처럼 튀지 않는다
      expect(contrast(palette.darkCardLine, palette.darkCard)).toBeGreaterThan(1.05);
      expect(contrast(palette.darkCardLine, palette.darkCard)).toBeLessThan(2);
    }
  });

  it('테두리가 바탕과 구별된다', () => {
    for (const palette of [LIGHT, DARK]) {
      expect(contrast(palette.border, palette.bg)).toBeGreaterThan(1.05);
      expect(contrast(palette.borderStrong, palette.surface)).toBeGreaterThan(1.1);
    }
  });
});
