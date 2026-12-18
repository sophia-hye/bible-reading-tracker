-- 0023 약관 동의 (FR-38)
--
-- Google Play의 UGC 정책은 "이용자가 콘텐츠를 만들거나 올리기 전에 약관에 동의하게 할 것"을
-- 요구한다. 신고·차단과 달리 이것은 화면만으로는 모자라다 - 동의했다는 사실이 남아 있어야
-- 하고, 기기 메모리에 두면 앱을 지웠다 깔 때 사라진다(0022에서 겪은 것과 같은 일).
--
-- **판 번호를 함께 적는다.** 약관을 고치면 다시 받아야 하는 날이 오는데, 그때 "언제
-- 동의했는가"만 있으면 어느 판에 동의한 것인지 알 수 없다. 약관 제3조에서 불리한 변경은
-- 따로 동의를 받겠다고 적었으므로, 그 약속을 지킬 수단이 여기 있어야 한다.
--
-- 동의를 취소하는 길은 두지 않는다. 취소하면 글을 쓸 수 없고 그것은 탈퇴와 같은데,
-- 탈퇴는 계정 삭제로 한다. 가운데 상태를 만들면 설명할 수 없는 자리가 생긴다.

create table if not exists public.brt_terms_accept (
  user_id uuid primary key references auth.users (id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now()
);

alter table public.brt_terms_accept enable row level security;

-- 내 동의만 읽는다. 쓰기는 아래 definer 함수로만 한다
drop policy if exists brt_terms_read_own on public.brt_terms_accept;
create policy brt_terms_read_own on public.brt_terms_accept
  for select using (user_id = (select auth.uid()));

-- ══ 동의하기 ══
create or replace function public.brt_terms_accept_set(p_version text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'auth required';
  end if;
  if coalesce(trim(p_version), '') = '' then
    raise exception 'version required';
  end if;

  -- 다시 동의하면 판 번호와 시각을 새로 적는다
  insert into public.brt_terms_accept (user_id, version)
  values (v_me, trim(p_version))
  on conflict (user_id) do update
    set version = excluded.version,
        accepted_at = now();
end;
$$;

-- ══ 어느 판에 동의했는가 ══
--
-- 동의한 적이 없으면 빈 줄을 돌려준다. 앱은 그것을 "동의 필요"로 읽는다.
create or replace function public.brt_terms_accepted()
returns table (version text, accepted_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select t.version, t.accepted_at
  from public.brt_terms_accept t
  where t.user_id = auth.uid();
$$;

-- ══ 글을 올리기 전에 막는다 ══
--
-- 화면에서도 막지만 서버에서도 막는다. 약관 제4조 제3항에 "동의가 없으면 글을 올리는
-- 기능을 막는다"고 적었으므로 적은 대로여야 한다. 화면만 막으면 적은 것과 다르다.
--
-- **함수를 고치지 않고 트리거로 건다.** 글을 만드는 길이 셋이고(brt_create_post,
-- brt_share_qt, brt_create_group) 앞으로 더 늘 텐데, 함수마다 한 줄씩 넣으면 새 함수를
-- 만들 때 빠뜨린다. 표에 걸어 두면 어느 길로 들어와도 걸린다.
--
-- auth.uid()가 없으면 지나보낸다. 그것은 service_role로 손보는 경우이고, 동의할 사람이
-- 없는 자리다. 사용자 경로는 모두 auth를 거치므로 빠져나갈 틈이 아니다.
create or replace function public.brt_terms_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not exists (
    select 1 from public.brt_terms_accept t where t.user_id = auth.uid()
  ) then
    raise exception 'terms not accepted';
  end if;
  return new;
end;
$$;

drop trigger if exists brt_terms_guard_post on public.brt_post;
create trigger brt_terms_guard_post
  before insert on public.brt_post
  for each row execute function public.brt_terms_guard();

drop trigger if exists brt_terms_guard_group on public.brt_group;
create trigger brt_terms_guard_group
  before insert on public.brt_group
  for each row execute function public.brt_terms_guard();

-- 함수를 다시 만들면 ACL이 초기화된다 (0010의 교훈)
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_terms_accept_set(text)',
    'brt_terms_accepted()'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;

revoke all on table public.brt_terms_accept from anon;
revoke all on table public.brt_terms_accept from authenticated;
grant select on table public.brt_terms_accept to authenticated;

-- 트리거 함수는 사용자가 직접 부를 일이 없다. 트리거로만 돈다
revoke all on function public.brt_terms_guard() from public;
revoke execute on function public.brt_terms_guard() from anon;
revoke execute on function public.brt_terms_guard() from authenticated;
