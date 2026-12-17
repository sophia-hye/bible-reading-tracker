/**
 * 본문을 다 읽었다고 눌렀을 때 어디로 넘길 것인가.
 *
 * 다 읽은 사람이 다음에 할 일은 하나뿐인데, 그걸 또 손으로 찾게 하면 읽던 흐름이 거기서
 * 끊긴다. 그래서 다음 장을 펴 준다.
 */
export interface AdvanceInput {
  /** 눌러서 읽음이 되었는가(해제가 아니라) */
  readonly done: boolean;
  /** 지금 보고 있는 장 */
  readonly chapter: number;
  /** 이 책의 장 수. 책을 못 찾았으면 null */
  readonly chapterCount: number | null;
  /** 읽기 차례에 다음 권이 남아 있는가 */
  readonly hasNextBook: boolean;
}

/**
 * 넘길 장 번호. 넘기지 않을 자리에서는 null.
 *
 * 책의 마지막 장을 넘어서는 번호를 돌려주는 것은 일부러다 - 받는 쪽이 그것을 "다음 권의
 * 첫 장"으로 읽는다. 여기서는 "넘길 것인가"만 가린다.
 */
export function advanceAfterRead({
  done,
  chapter,
  chapterCount,
  hasNextBook,
}: AdvanceInput): number | null {
  // 해제할 때는 넘기지 않는다 - 잘못 눌러 되돌리는 길이고, 되돌리자마자 화면이 움직이면
  // 무엇을 되돌렸는지 보이지 않는다
  if (!done) return null;
  if (chapterCount === null) return null;
  // 책의 마지막 장이어도 다음 권이 있으면 넘긴다 - 거기서 멈추면 홈으로 나갔다 와야 했다
  if (chapter >= chapterCount && !hasNextBook) return null;
  return chapter + 1;
}
