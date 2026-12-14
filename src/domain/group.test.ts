import { BIBLE_BOOKS } from '../data/bibleData';
import { CHALLENGE_PRESETS, GROUP_GOAL_KINDS, goalChaptersFor } from './group';

describe('그룹 목표 범위', () => {
  it('전체가 먼저 오고, 목표 화면과 같은 범위를 쓴다', () => {
    expect(GROUP_GOAL_KINDS[0]).toBe('whole');
    expect(GROUP_GOAL_KINDS).toContain('nt');
    expect(GROUP_GOAL_KINDS).toContain('psalms-proverbs');
    expect(new Set(GROUP_GOAL_KINDS).size).toBe(GROUP_GOAL_KINDS.length);
  });

  it('범위의 장 수는 성경 데이터에서 나온다 — 손으로 적은 수가 아니다', () => {
    expect(goalChaptersFor('whole', BIBLE_BOOKS)).toBe(1189);
    expect(goalChaptersFor('nt', BIBLE_BOOKS)).toBe(260);
    expect(goalChaptersFor('psalms-proverbs', BIBLE_BOOKS)).toBe(181);
  });

  it('모르는 범위는 전체로 둔다 — 0장짜리 목표를 만들지 않는다', () => {
    expect(goalChaptersFor('엉터리', BIBLE_BOOKS)).toBe(1189);
  });

  it('챌린지 프리셋의 범위는 모두 아는 범위다', () => {
    for (const preset of CHALLENGE_PRESETS) {
      expect(GROUP_GOAL_KINDS).toContain(preset.goalKind);
      expect(preset.days).toBeGreaterThan(0);
      expect(goalChaptersFor(preset.goalKind, BIBLE_BOOKS)).toBeGreaterThan(0);
    }
  });
});
