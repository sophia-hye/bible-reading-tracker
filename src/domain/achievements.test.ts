import {
  BADGES,
  BADGE_GROUPS,
  BADGE_GROUP_TITLES,
  badgeText,
  earnedBadges,
  type BadgeInput,
  type DayCount,
} from './achievements';

const base: BadgeInput = {
  readCount: 0,
  streak: 0,
  completedBooks: new Set(),
  completedCycles: 0,
  days: [],
  noteCount: 0,
  highlightCount: 0,
};

/** 날짜를 이어 붙인다 (yyyy-mm-dd) */
function days(...dates: string[]): DayCount[] {
  return dates.map((date) => ({ date, chapters: 1 }));
}

/** 범위의 모든 권을 완독한 상태 */
function booksThrough(from: number, to: number): Set<number> {
  const s = new Set<number>();
  for (let order = from; order <= to; order += 1) s.add(order);
  return s;
}

describe('배지 목록', () => {
  it('백 개다 — 한두 달이면 바닥이 보이는 목록이면 안 된다', () => {
    expect(BADGES).toHaveLength(100);
  });

  it('열쇠가 겹치지 않는다 — 겹치면 하나를 받고 둘이 켜진다', () => {
    expect(new Set(BADGES.map((b) => b.key)).size).toBe(BADGES.length);
  });

  it('모든 배지에 두 말의 이름과 설명이 있다 — 영어 화면에 한국어가 섞이면 안 된다', () => {
    for (const badge of BADGES) {
      expect(badge.name.ko.length).toBeGreaterThan(0);
      expect(badge.name.en.length).toBeGreaterThan(0);
      expect(badge.desc.ko.length).toBeGreaterThan(0);
      expect(badge.desc.en.length).toBeGreaterThan(0);
    }
  });

  it('영어 이름에 한글이 남아 있지 않다', () => {
    const hangul = /[\uAC00-\uD7A3]/;
    for (const badge of BADGES) {
      expect(hangul.test(badge.name.en)).toBe(false);
      expect(hangul.test(badge.desc.en)).toBe(false);
    }
    for (const group of BADGE_GROUPS) {
      expect(hangul.test(BADGE_GROUP_TITLES[group].en)).toBe(false);
    }
  });

  it('영어 이름도 서로 겹치지 않는다 — 같은 이름 둘이면 어느 쪽을 받았는지 알 수 없다', () => {
    const names = BADGES.map((b) => b.name.en);
    expect(new Set(names).size).toBe(names.length);
  });

  it('하나와 여럿을 가른다 — "1 chapters"는 배지 이름값을 못 한다', () => {
    const first = BADGES.find((b) => b.key === 'chapters_1');
    expect(first?.desc.en).toBe('Read 1 chapter');
    expect(BADGES.find((b) => b.key === 'chapters_10')?.desc.en).toBe('Read 10 chapters');
    expect(BADGES.find((b) => b.key === 'cycle_1')?.desc.en).toBe('Finished the Bible 1 time');
    expect(BADGES.find((b) => b.key === 'cycle_3')?.desc.en).toBe('Finished the Bible 3 times');
  });

  it('badgeText는 지금 말을 고르고, 모르는 말은 한국어로 둔다', () => {
    const psalms = BADGES.find((b) => b.key === 'book_19')!;
    expect(badgeText(psalms.name, 'ko')).toBe('백오십 편 전부');
    expect(badgeText(psalms.name, 'en')).toBe('All 150 Psalms');
    expect(badgeText(psalms.desc, 'en')).toBe('Psalms finished');
  });

  it('모든 배지가 화면이 아는 계열에 든다', () => {
    for (const badge of BADGES) {
      expect(BADGE_GROUPS).toContain(badge.group);
      expect(BADGE_GROUP_TITLES[badge.group].ko.length).toBeGreaterThan(0);
    }
  });

  it('빈 계열은 없다 — 제목만 있고 칸이 없는 줄을 그리지 않는다', () => {
    for (const group of BADGE_GROUPS) {
      expect(BADGES.filter((b) => b.group === group).length).toBeGreaterThan(0);
    }
  });
});

describe('earnedBadges — 아무것도 없을 때', () => {
  it('하나도 주지 않는다', () => {
    expect(earnedBadges(base).size).toBe(0);
  });
});

describe('문턱 계열은 아래 것을 함께 준다', () => {
  it('장 수', () => {
    const s = earnedBadges({ ...base, readCount: 150 });
    expect(s.has('chapters_1')).toBe(true);
    expect(s.has('chapters_150')).toBe(true);
    expect(s.has('chapters_300')).toBe(false);
  });

  it('연속 일수', () => {
    const s = earnedBadges({ ...base, streak: 30 });
    expect(s.has('streak_7')).toBe(true);
    expect(s.has('streak_30')).toBe(true);
    expect(s.has('streak_60')).toBe(false);
  });

  it('회독', () => {
    const s = earnedBadges({ ...base, completedCycles: 7 });
    expect(s.has('cycle_1')).toBe(true);
    expect(s.has('cycle_7')).toBe(true);
    expect(s.has('cycle_10')).toBe(false);
  });

  it('메모와 하이라이트는 서로 다른 계열이다', () => {
    const s = earnedBadges({ ...base, noteCount: 10, highlightCount: 1 });
    expect(s.has('notes_10')).toBe(true);
    expect(s.has('highlights_1')).toBe(true);
    expect(s.has('highlights_10')).toBe(false);
  });
});

describe('읽은 날과 하루 최다', () => {
  it('읽은 날은 날짜 수로 센다 (같은 날이 여러 줄이어도 하루다)', () => {
    const input = {
      ...base,
      days: [
        { date: '2026-12-01', chapters: 2 },
        { date: '2026-12-01', chapters: 3 },
      ],
    };
    expect(earnedBadges(input).has('days_10')).toBe(false);
  });

  it('하루 최다는 가장 많이 읽은 날로 센다', () => {
    const input = {
      ...base,
      days: [
        { date: '2026-12-01', chapters: 3 },
        { date: '2026-12-02', chapters: 21 },
      ],
    };
    const s = earnedBadges(input);
    expect(s.has('bestday_20')).toBe(true);
    expect(s.has('bestday_30')).toBe(false);
  });
});

describe('권·묶음 완독', () => {
  it('완독한 권 수로 센다', () => {
    const s = earnedBadges({ ...base, completedBooks: booksThrough(1, 5) });
    expect(s.has('books_5')).toBe(true);
    expect(s.has('books_10')).toBe(false);
  });

  it('묶음은 그 안의 권이 모두 끝나야 한다', () => {
    const almost = booksThrough(1, 4);
    expect(earnedBadges({ ...base, completedBooks: almost }).has('pentateuch')).toBe(false);
    expect(earnedBadges({ ...base, completedBooks: booksThrough(1, 5) }).has('pentateuch')).toBe(
      true,
    );
  });

  it('구약을 끝내도 신약 배지는 주지 않는다', () => {
    const s = earnedBadges({ ...base, completedBooks: booksThrough(1, 39) });
    expect(s.has('ot_done')).toBe(true);
    expect(s.has('nt_done')).toBe(false);
  });

  it('고른 책에는 제 배지가 붙는다', () => {
    const s = earnedBadges({ ...base, completedBooks: new Set([19]) });
    expect(s.has('book_19')).toBe(true);
    expect(s.has('book_20')).toBe(false);
  });

  it('배지가 없는 권을 끝내도 권 수에는 들어간다', () => {
    // 2(출애굽기)는 제 배지가 없지만 완독 수와 오경 묶음에는 센다
    const s = earnedBadges({ ...base, completedBooks: new Set([2]) });
    expect(s.has('books_1')).toBe(true);
    expect(s.has('book_2')).toBe(false);
  });
});

describe('발자취 — 날짜가 말해 주는 것', () => {
  it('1월 1일에 읽으면 새해 첫날', () => {
    expect(earnedBadges({ ...base, days: days('2027-01-01') }).has('trail_new_year')).toBe(true);
    expect(earnedBadges({ ...base, days: days('2027-01-02') }).has('trail_new_year')).toBe(false);
  });

  it('12월 25일에 읽으면 성탄절', () => {
    expect(earnedBadges({ ...base, days: days('2026-12-25') }).has('trail_christmas')).toBe(true);
  });

  it('토요일과 이튿날 일요일을 읽으면 주말 이틀', () => {
    // 2026-12-05는 토요일, 06은 일요일
    expect(
      earnedBadges({ ...base, days: days('2026-12-05', '2026-12-06') }).has('trail_weekend'),
    ).toBe(true);
  });

  it('토요일만 읽거나 하루를 건너뛰면 주말 이틀이 아니다', () => {
    expect(earnedBadges({ ...base, days: days('2026-12-05') }).has('trail_weekend')).toBe(false);
    expect(
      earnedBadges({ ...base, days: days('2026-12-05', '2026-12-07') }).has('trail_weekend'),
    ).toBe(false);
  });

  it('어느 달을 하루도 빠짐없이 읽으면 한 달 모두', () => {
    const all = Array.from({ length: 30 }, (_v, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
    expect(earnedBadges({ ...base, days: days(...all) }).has('trail_full_month')).toBe(true);
    expect(earnedBadges({ ...base, days: days(...all.slice(1)) }).has('trail_full_month')).toBe(
      false,
    );
  });

  it('2월의 날 수는 그 해에 맞춰 센다 (윤년)', () => {
    const feb2028 = Array.from(
      { length: 29 },
      (_v, i) => `2028-02-${String(i + 1).padStart(2, '0')}`,
    );
    expect(earnedBadges({ ...base, days: days(...feb2028) }).has('trail_full_month')).toBe(true);
    expect(
      earnedBadges({ ...base, days: days(...feb2028.slice(0, 28)) }).has('trail_full_month'),
    ).toBe(false);
  });

  it('한 달 넘게 쉬었다가 다시 오면 돌아온 사람', () => {
    expect(
      earnedBadges({ ...base, days: days('2026-01-01', '2026-03-01') }).has('trail_comeback'),
    ).toBe(true);
    expect(
      earnedBadges({ ...base, days: days('2026-01-01', '2026-01-20') }).has('trail_comeback'),
    ).toBe(false);
  });

  it('날짜가 뒤섞여 들어와도 같은 답을 준다 — 조회 순서에 따라 붙었다 떨어지면 안 된다', () => {
    const shuffled = days('2026-03-01', '2026-01-01');
    expect(earnedBadges({ ...base, days: shuffled }).has('trail_comeback')).toBe(true);
  });
});
