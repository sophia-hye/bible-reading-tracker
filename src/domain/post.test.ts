// 기도제목의 만료·아카이브·중보 규칙 (FR-33).

import { expiresOn, isArchived, postStatus, prayerCount, hasPrayed } from './post';

describe('expiresOn', () => {
  it('기간을 안 정하면 만료가 없다', () => {
    expect(expiresOn({ life: 'none', createdOn: '2026-12-17' })).toBeNull();
  });

  it('7일과 30일을 센다', () => {
    expect(expiresOn({ life: 'd7', createdOn: '2026-12-17' })).toBe('2026-12-24');
    expect(expiresOn({ life: 'd30', createdOn: '2026-12-17' })).toBe('2027-01-16');
  });

  it('직접 정한 날수를 센다', () => {
    expect(expiresOn({ life: 'custom', createdOn: '2026-12-17', customDays: 3 })).toBe(
      '2026-12-20',
    );
  });

  it('직접 정한 날수가 범위를 벗어나면 끌어당긴다', () => {
    expect(expiresOn({ life: 'custom', createdOn: '2026-12-17', customDays: 0 })).toBe(
      '2026-12-18',
    );
    expect(expiresOn({ life: 'custom', createdOn: '2026-12-17', customDays: 9999 })).toBe(
      expiresOn({ life: 'custom', createdOn: '2026-12-17', customDays: 365 }),
    );
  });

  it('직접인데 날수가 없으면 만료를 두지 않는다', () => {
    // 셀 수 없는 값으로 날짜를 지어내느니, 사라지지 않는 편이 낫다
    expect(expiresOn({ life: 'custom', createdOn: '2026-12-17' })).toBeNull();
  });
});

describe('isArchived', () => {
  it('만료일 당일은 아직 보인다', () => {
    // 하루 어긋나면 적어 둔 기간보다 하루 일찍 사라진다
    expect(isArchived('2026-12-17', '2026-12-17')).toBe(false);
  });

  it('만료일이 지나면 아카이브된다', () => {
    expect(isArchived('2026-12-17', '2026-12-18')).toBe(true);
  });

  it('만료가 없으면 아카이브되지 않는다', () => {
    expect(isArchived(null, '2099-01-01')).toBe(false);
  });

  it('날짜를 못 읽으면 아카이브하지 않는다', () => {
    // 못 읽었다고 남의 기도제목을 치우지 않는다
    expect(isArchived('', '2026-12-18')).toBe(false);
  });
});

describe('prayerCount', () => {
  it('중보한 사람 수를 센다', () => {
    const reactions = [
      { userId: 'a', kind: 'pray' },
      { userId: 'b', kind: 'pray' },
    ];
    expect(prayerCount(reactions)).toBe(2);
  });

  it('한 사람이 여러 번 눌러도 하나로 센다', () => {
    const reactions = [
      { userId: 'a', kind: 'pray' },
      { userId: 'a', kind: 'pray' },
    ];
    expect(prayerCount(reactions)).toBe(1);
  });

  it('중보가 아닌 리액션은 세지 않는다', () => {
    expect(prayerCount([{ userId: 'a', kind: 'like' }])).toBe(0);
  });

  it('빈 목록은 0이다', () => {
    expect(prayerCount([])).toBe(0);
  });
});

describe('hasPrayed', () => {
  it('내가 눌렀으면 참이다', () => {
    expect(hasPrayed([{ userId: 'me', kind: 'pray' }], 'me')).toBe(true);
  });

  it('남이 누른 것은 내 것이 아니다', () => {
    expect(hasPrayed([{ userId: 'you', kind: 'pray' }], 'me')).toBe(false);
  });

  it('다른 종류를 누른 것은 중보가 아니다', () => {
    expect(hasPrayed([{ userId: 'me', kind: 'like' }], 'me')).toBe(false);
  });
});

describe('postStatus', () => {
  it('그대로면 열려 있다', () => {
    expect(postStatus({ expiresOn: null, answeredOn: null }, '2026-12-17')).toBe('open');
  });

  it('응답되면 응답됨이다', () => {
    expect(postStatus({ expiresOn: null, answeredOn: '2026-12-16' }, '2026-12-17')).toBe(
      'answered',
    );
  });

  it('응답된 글도 만료되면 아카이브된다', () => {
    // 응답됨 표시가 만료를 막지는 않는다 - 안 그러면 목록이 영영 안 줄어든다
    expect(postStatus({ expiresOn: '2026-12-16', answeredOn: '2026-12-15' }, '2026-12-17')).toBe(
      'archived',
    );
  });

  it('만료일 당일에 응답되면 아직 응답됨이다', () => {
    expect(postStatus({ expiresOn: '2026-12-17', answeredOn: '2026-12-17' }, '2026-12-17')).toBe(
      'answered',
    );
  });
});
