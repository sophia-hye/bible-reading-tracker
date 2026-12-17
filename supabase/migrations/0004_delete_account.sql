-- 한장한절 — 회원 탈퇴(계정 삭제) RPC
-- Apple 심사 가이드라인 5.1.1(v): 계정을 만들 수 있는 앱은 앱 안에서 계정을 지울 수 있어야 한다.
-- Supabase 대시보드 → SQL Editor 에 붙여 실행. 여러 번 실행해도 결과가 같다.
--
-- 왜 함수가 필요한가: 클라이언트가 쓰는 anon 키로는 auth.users 행을 지울 수 없다.
-- 지울 수 있는 권한으로 도는 함수를 하나 두고, 그 함수가 "부른 사람 자신"만 지우게 한다.
--
-- 인자를 받지 않는다. 지울 대상을 인자로 받으면 로그인한 아무나 남의 계정을 지울 수 있다.
-- 대상은 오직 auth.uid() — 요청에 실린 토큰에서 나오는 값이다.
--
-- auth.users 행이 사라지면 brt_* 표의 행은 on delete cascade로 함께 사라진다(0001·0003).
-- 그래서 표를 하나씩 지우지 않는다 — 표가 늘 때 여기를 고치는 것을 잊어도 안전하다.

create or replace function public.brt_delete_account()
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  -- 토큰이 없거나 만료된 호출. definer 함수이므로 여기서 막지 않으면 uid가 null인 채로
  -- delete가 돌아 "아무 행도 안 지움"으로 조용히 성공한다 — 앱은 지워진 줄로 안다.
  if uid is null then
    raise exception 'not authenticated';
  end if;

  delete from auth.users where id = uid;
end;
$$;

-- 이 함수는 definer이므로 실행 권한을 좁힌다. 로그인한 사용자만 부를 수 있다.
revoke all on function public.brt_delete_account() from public;
revoke all on function public.brt_delete_account() from anon;
grant execute on function public.brt_delete_account() to authenticated;

-- 함수 소유자가 auth.users를 지울 수 있는 역할이어야 한다(대시보드 SQL Editor에서 실행하면
-- postgres가 소유자가 된다). 소유자를 바꿀 때 이 조건을 함께 확인할 것.
