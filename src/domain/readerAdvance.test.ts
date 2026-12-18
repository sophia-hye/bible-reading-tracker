import { advanceAfterRead } from './readerAdvance';

describe('advanceAfterRead — 다 읽음을 누른 뒤 어디로 넘길 것인가', () => {
  it('다음 장이 남아 있으면 다음 장을 편다', () => {
    expect(advanceAfterRead({ done: true, chapter: 3, chapterCount: 50, hasNextBook: true })).toBe(
      4,
    );
  });

  it('해제할 때는 넘기지 않는다', () => {
    // 잘못 눌러 되돌리는 길이다. 되돌리자마자 화면이 움직이면 무엇을 되돌렸는지 보이지 않는다
    expect(
      advanceAfterRead({ done: false, chapter: 3, chapterCount: 50, hasNextBook: true }),
    ).toBeNull();
  });

  it('책의 마지막 장이어도 다음 권이 있으면 넘긴다', () => {
    // 나훔(3장)을 다 읽으면 하박국으로 건너간다 - 여기서 멈추면 홈으로 나갔다 와야 했다
    expect(advanceAfterRead({ done: true, chapter: 3, chapterCount: 3, hasNextBook: true })).toBe(
      4,
    );
  });

  it('마지막 권의 마지막 장이면 넘기지 않는다', () => {
    expect(
      advanceAfterRead({ done: true, chapter: 22, chapterCount: 22, hasNextBook: false }),
    ).toBeNull();
  });

  it('한 장짜리 책도 다음 권으로 넘어간다', () => {
    // 오바댜·유다서처럼 1장뿐인 책
    expect(advanceAfterRead({ done: true, chapter: 1, chapterCount: 1, hasNextBook: true })).toBe(
      2,
    );
  });

  it('장 수를 모르면 넘기지 않는다', () => {
    // 데이터에 없는 장은 화면에 그려지지 않지만, 넘김까지 함께 멎어야 한다
    expect(
      advanceAfterRead({ done: true, chapter: 1, chapterCount: null, hasNextBook: true }),
    ).toBeNull();
  });
});
