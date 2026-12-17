-- 한 계정 한 기기 (설계 §3.7b / Plan FR-56)
--
-- 목적은 계정 돌려쓰기 방지다. 마지막에 로그인한 기기가 이긴다 — 새 기기가 등록하면
-- 이전 기기는 다음 확인 때 스스로 로그아웃한다(src/domain/deviceGuard.ts).
--
-- 등록된 기기는 프로필에 둔다. 기기 목록이 필요한 기능이 없으므로 표를 따로 만들지 않는다.
-- 0001을 적용한 프로젝트에 그대로 얹을 수 있다.

alter table public.brt_profile
  add column if not exists device_id text,
  add column if not exists device_claimed_at timestamptz;

-- ── 이 기기를 등록한다. 직전에 등록돼 있던 기기를 돌려준다(없으면 null) ──
--
-- security definer인 이유: 프로필 행이 아직 없는 계정도 등록할 수 있어야 하고,
-- 대상은 토큰의 auth.uid()로 못박아 남의 기기를 바꿀 수 없게 한다.
create or replace function public.brt_claim_device(p_device text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_prev text;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if p_device is null or length(trim(p_device)) = 0 then
    raise exception 'device id required';
  end if;

  -- 직전 값을 먼저 잡는다. for update로 같은 계정의 동시 등록을 한 줄로 세운다
  select device_id into v_prev
  from public.brt_profile
  where id = v_user
  for update;

  insert into public.brt_profile (id, device_id, device_claimed_at)
  values (v_user, p_device, now())
  on conflict (id) do update
    set device_id = excluded.device_id,
        device_claimed_at = excluded.device_claimed_at,
        updated_at = now();

  return v_prev;
end;
$$;

revoke all on function public.brt_claim_device(text) from public;
grant execute on function public.brt_claim_device(text) to authenticated;
