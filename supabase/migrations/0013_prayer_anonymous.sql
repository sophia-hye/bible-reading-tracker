-- 누가 중보했는지는 서로 보이지 않는다 (0012 뒤처리)
--
-- 0012는 brt_post_reaction에 읽기 정책을 두어 같은 그룹이면 리액션 줄을 읽게 했다.
-- 그러면 /rest/v1/brt_post_reaction?select=user_id 로 **누가 기도했는지 명단이 나온다**.
-- 화면은 수만 보여 주는데 표는 신원을 내주고 있었던 셈이다.
--
-- 목록 함수(brt_group_posts)와 중보 함수(brt_pray)는 security definer라 표 소유자
-- 권한으로 돌고, 두 표 모두 force_rls가 꺼져 있다. 그래서 정책을 떼어도 수는 그대로
-- 세어진다 — 앱이 잃는 것이 없다.
--
-- 기도제목에는 건강·가족 같은 것이 적힌다. "누가 내 기도제목에 기도했는지"는 서로
-- 보이지 않는 편이 안전하고, 중보를 누르는 쪽도 눈치를 덜 본다.
--
-- 글 본문 쪽 정책(brt_post_read)은 남긴다. 그 표는 RPC가 주는 것과 같은 것만 내준다.

drop policy if exists brt_post_reaction_read on public.brt_post_reaction;

-- 읽기 정책이 하나도 없으므로 로그인한 쪽의 직접 조회는 빈 결과를 받는다.
-- 쓰기는 0012와 마찬가지로 RPC(brt_pray)로만 간다.
