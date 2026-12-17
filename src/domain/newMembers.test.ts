import { latestJoin, newMemberIds, type JoinedMember } from './newMembers';

function m(userId: string, joinedAt: string): JoinedMember {
  return { userId, joinedAt };
}

describe('latestJoin', () => {
  it('가장 나중에 들어온 사람의 시각을 고른다', () => {
    expect(
      latestJoin([
        m('a', '2026-12-10T00:00:00+00:00'),
        m('c', '2026-12-17T09:00:00+00:00'),
        m('b', '2026-12-15T00:00:00+00:00'),
      ]),
    ).toBe('2026-12-17T09:00:00+00:00');
  });

  it('아무도 없으면 빈 값이다', () => {
    expect(latestJoin([])).toBe('');
  });

  it('읽을 수 없는 시각은 고르지 않는다', () => {
    expect(latestJoin([m('a', '어제'), m('b', '2026-12-01T00:00:00+00:00')])).toBe(
      '2026-12-01T00:00:00+00:00',
    );
  });
});

describe('newMemberIds', () => {
  const roster = [
    m('me', '2026-12-01T00:00:00+00:00'),
    m('old', '2026-12-10T00:00:00+00:00'),
    m('new', '2026-12-17T09:00:00+00:00'),
  ];

  it('처음 보는 그룹에서는 아무도 새 사람이 아니다', () => {
    // 들어가자마자 명단 전체에 '새로'가 붙으면 알림이 아니라 소음이다
    expect(newMemberIds(roster, '', 'me')).toEqual([]);
  });

  it('마지막으로 본 뒤에 들어온 사람만 고른다', () => {
    expect(newMemberIds(roster, '2026-12-10T00:00:00+00:00', 'me')).toEqual(['new']);
  });

  it('같은 시각은 이미 본 것이다', () => {
    expect(newMemberIds(roster, '2026-12-17T09:00:00+00:00', 'me')).toEqual([]);
  });

  it('나는 새 사람이 아니다', () => {
    // 내가 들어온 것을 나에게 알릴 이유가 없다
    expect(
      newMemberIds([m('me', '2026-12-17T09:00:00+00:00')], '2026-12-01T00:00:00+00:00', 'me'),
    ).toEqual([]);
  });

  it('읽을 수 없는 시각은 새 사람으로 보지 않는다', () => {
    // 모르는 값으로 '새로 왔다'고 말하지 않는다
    expect(newMemberIds([m('x', '')], '2026-12-01T00:00:00+00:00', 'me')).toEqual([]);
  });

  it('여럿이면 들어온 순서대로 돌려준다', () => {
    expect(
      newMemberIds(
        [m('b', '2026-12-17T10:00:00+00:00'), m('a', '2026-12-17T09:00:00+00:00')],
        '2026-12-16T00:00:00+00:00',
        'me',
      ),
    ).toEqual(['a', 'b']);
  });
});
