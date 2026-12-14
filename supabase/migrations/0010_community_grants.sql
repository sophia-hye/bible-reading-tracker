-- 로그인하지 않은 쪽에서 RPC를 부를 수 있는 구멍을 막는다 (0009 뒤처리)
--
-- 0009는 `revoke all ... from public` 뒤에 `grant ... to authenticated`를 했다.
-- 그런데 Supabase는 public 스키마에 만들어지는 함수마다 anon·authenticated에게
-- EXECUTE를 **기본 권한으로 따로** 준다(alter default privileges). public(유사 역할)
-- 에서 거둬들이는 것으로는 그 명시적 권한이 사라지지 않는다 — 그래서 anon이 여전히
-- /rest/v1/rpc/...를 부를 수 있었다.
--
-- 지금도 데이터가 새지는 않는다: 함수마다 auth.uid()가 null이면 'not authenticated'로
-- 끊거나 빈 결과를 돌려준다. 하지만 "막아 뒀다고 믿는 문"과 "실제로 잠긴 문"은 달라야
-- 한다. 로그인한 쪽만 부를 수 있게 못박는다.
--
-- 초대 코드를 만드는 함수는 **아무도** 직접 부를 수 없다 — 그룹 만들기 안에서만 쓰인다.

do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_is_member(uuid)',
    'brt_shares_group(uuid)',
    'brt_create_group(text,text,text,int,int)',
    'brt_join_group(text,text)',
    'brt_leave_group(uuid)',
    'brt_my_groups()',
    'brt_group_members(uuid)',
    'brt_create_challenge(uuid,text,text,int,int)',
    'brt_join_challenge(uuid)',
    'brt_group_challenges(uuid)',
    -- 같은 구멍이 열려 있던 기기 등록(0005·0006)도 함께 닫는다
    'brt_claim_device(text,text)'
  ] loop
    execute format('revoke execute on function public.%s from anon', fn);
  end loop;
end $$;

revoke execute on function public.brt_new_invite_code() from anon, authenticated;
