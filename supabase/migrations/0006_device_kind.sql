-- 기기 자리를 종류별로 나눈다 — 휴대폰 1대 + 태블릿 1대 (설계 §3.7b / Plan FR-56)
--
-- 0005는 계정당 기기를 하나만 두었다. 한 사람이 폰과 패드를 함께 쓰는 것은 정상이므로
-- 자리를 종류별로 나눈다. 휴대폰 두 대는 여전히 한 대만 남는다(마지막 기기가 이긴다).
--
-- 표를 따로 두는 이유: 자리가 둘이 되면 프로필에 열을 쌍으로 늘려야 하고, 셋째 종류가
-- 생기면 또 늘려야 한다. 행으로 두면 종류가 늘어도 스키마가 그대로다.

create table if not exists public.brt_device (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('phone', 'tablet')),
  device_id text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.brt_device enable row level security;

drop policy if exists brt_device_own on public.brt_device;
create policy brt_device_own on public.brt_device
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 0005로 등록해 둔 기기는 휴대폰 자리로 옮긴다
insert into public.brt_device (user_id, kind, device_id, claimed_at)
select id, 'phone', device_id, coalesce(device_claimed_at, now())
from public.brt_profile
where device_id is not null and length(trim(device_id)) > 0
on conflict (user_id, kind) do nothing;

alter table public.brt_profile
  drop column if exists device_id,
  drop column if exists device_claimed_at;

-- 0005의 1인자 함수는 지운다. create or replace로는 서명이 달라 겹쳐 남는다
drop function if exists public.brt_claim_device(text);

-- ── 이 기기를 제 종류 자리에 등록한다. 그 자리에 있던 기기를 돌려준다(없으면 null) ──
create or replace function public.brt_claim_device(p_device text, p_kind text)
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
  if p_kind is null or p_kind not in ('phone', 'tablet') then
    raise exception 'device kind must be phone or tablet';
  end if;

  select device_id into v_prev
  from public.brt_device
  where user_id = v_user and kind = p_kind
  for update;

  insert into public.brt_device (user_id, kind, device_id, claimed_at)
  values (v_user, p_kind, p_device, now())
  on conflict (user_id, kind) do update
    set device_id = excluded.device_id,
        claimed_at = excluded.claimed_at;

  return v_prev;
end;
$$;

revoke all on function public.brt_claim_device(text, text) from public;
grant execute on function public.brt_claim_device(text, text) to authenticated;
