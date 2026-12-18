-- 0021 차단 (FR-38)
--
-- Apple 심사지침 1.2는 UGC가 있는 앱에 "악성 사용자를 서비스에서 차단하는 수단"을
-- 비공개 그룹이라는 예외 없이 요구한다. Google Play는 1:1 기능(DM·태그·멘션)이 있을
-- 때만 요구해 지금은 해당이 없지만, 두 스토어에 같은 앱을 내므로 애플에 맞춘다.
--
-- **차단은 양쪽을 끊는다.** 내가 그 사람 글을 못 보는 것만으로는 모자라다 - 괴롭히는
-- 사람이 내 기도제목을 계속 읽을 수 있다면 그게 바로 문제다. 그래서 거르는 일을
-- 앱에 맡기지 않고 여기서 한다. 앱만 거르면 그 사람 글이 여전히 기기로 내려온다.
--
-- 명단에서는 지우지 않는다. 사람 수가 어긋나고 "어디 갔지?" 하게 되며, 무엇보다
-- 차단을 풀 자리가 없어진다. 대신 앱이 차단 표시를 붙인다.
--
-- 누가 나를 차단했는지는 알려 주지 않는다(brt_my_blocks는 내가 차단한 사람만 준다).
-- 알려 주면 차단이 또 다른 다툼거리가 된다.

-- ══ 1. 표 ══
create table if not exists public.brt_block (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint brt_block_not_self check (blocker_id <> blocked_id)
);

-- 양쪽을 끊으므로 "나를 차단한 사람" 방향으로도 찾는다
create index if not exists brt_block_reverse on public.brt_block (blocked_id);

alter table public.brt_block enable row level security;

-- 내가 건 차단만 읽는다. 쓰기는 아래 definer 함수로만 한다
drop policy if exists brt_block_read_own on public.brt_block;
create policy brt_block_read_own on public.brt_block
  for select using (blocker_id = (select auth.uid()));

-- ══ 2. 판정 ══
--
-- 둘 중 누구라도 상대를 차단했으면 참. 함수로 빼 두는 이유: 글 목록·QT 목록·중보
-- 세 군데가 같은 판정을 써야 하는데, 복사해 두면 한 군데만 고치는 날이 온다.
create or replace function public.brt_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.brt_block b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

-- ══ 3. 차단하기·풀기 ══
create or replace function public.brt_block_set(p_user uuid, p_on boolean)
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
  if p_user = v_me then
    raise exception 'cannot block yourself';
  end if;

  if p_on then
    -- 같은 그룹 사람만 차단할 수 있다. 아무 id나 넣어 표를 채우지 못하게 한다.
    -- (차단한 뒤 그룹을 나가도 차단은 남는다 - 다시 들어왔을 때 풀려 있으면 안 된다)
    if not exists (
      select 1
      from public.brt_group_member m1
      join public.brt_group_member m2 on m2.group_id = m1.group_id
      where m1.user_id = v_me and m2.user_id = p_user
    ) then
      raise exception 'not in the same group';
    end if;

    insert into public.brt_block (blocker_id, blocked_id)
    values (v_me, p_user)
    on conflict do nothing;
  else
    delete from public.brt_block
    where blocker_id = v_me and blocked_id = p_user;
  end if;
end;
$$;

-- 내가 차단한 사람들. 나를 차단한 사람은 주지 않는다
create or replace function public.brt_my_blocks()
returns table (blocked_id uuid, nickname text, created_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select
    b.blocked_id,
    -- 같은 그룹에 아직 있으면 이름을 보여 준다. 없으면 앱이 '나간 사람'으로 적는다
    (select m.nickname
       from public.brt_group_member m
       join public.brt_group_member me on me.group_id = m.group_id
      where m.user_id = b.blocked_id and me.user_id = auth.uid()
      limit 1),
    b.created_at
  from public.brt_block b
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
$$;

-- ══ 4. 목록에서 걸러 낸다 ══
--
-- 서버의 지금 정의를 그대로 가져와 where 한 줄만 더한다(2026-12-18 pg_get_functiondef).
-- returns table이 그대로이므로 drop 없이 replace로 된다.
create or replace function public.brt_group_posts(
  p_group uuid,
  p_include_archived boolean default false
)
returns table (
  id uuid,
  author_id uuid,
  author_nickname text,
  body text,
  expires_on date,
  answered_on date,
  created_at timestamptz,
  pray_count int,
  i_prayed boolean
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;

  return query
  select
    p.id,
    p.author_id,
    m.nickname,
    p.body,
    p.expires_on,
    p.answered_on,
    p.created_at,
    (select count(*)::int from public.brt_post_reaction r where r.post_id = p.id),
    exists (
      select 1
      from public.brt_post_reaction r
      where r.post_id = p.id and r.user_id = auth.uid()
    )
  from public.brt_post p
  left join public.brt_group_member m
    on m.group_id = p.group_id and m.user_id = p.author_id
  where p.group_id = p_group
    and p.kind = 'prayer'
    and (p_include_archived or p.expires_on is null or p.expires_on >= current_date)
    -- 차단한 사람과 나를 차단한 사람의 글은 내려보내지 않는다 (0021)
    and not public.brt_blocked_pair(auth.uid(), p.author_id)
  order by p.created_at desc;
end;
$$;

create or replace function public.brt_group_qt(p_group uuid)
returns table (
  id uuid,
  author_id uuid,
  author_nickname text,
  verse_ref text,
  title text,
  summary text,
  question text,
  body text,
  application text,
  prayer text,
  qt_on date,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;

  return query
  select
    p.id,
    p.author_id,
    m.nickname,
    coalesce(p.verse_ref, ''),
    coalesce(p.title, ''),
    coalesce(p.summary, ''),
    coalesce(p.question, ''),
    p.body,
    coalesce(p.application, ''),
    coalesce(p.prayer, ''),
    p.qt_on,
    p.created_at
  from public.brt_post p
  left join public.brt_group_member m
    on m.group_id = p.group_id and m.user_id = p.author_id
  where p.group_id = p_group
    and p.kind = 'qt'
    -- 차단한 사람과 나를 차단한 사람의 글은 내려보내지 않는다 (0021)
    and not public.brt_blocked_pair(auth.uid(), p.author_id)
  order by coalesce(p.qt_on, p.created_at::date) desc, p.created_at desc;
end;
$$;

-- 중보도 막는다. 글이 안 보이면 누를 일도 없지만, 차단 전에 받아 둔 목록으로
-- 부를 수 있으므로 서버에서 한 번 더 막는다
create or replace function public.brt_pray(p_post uuid, p_on boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.brt_post_visible(p_post) then
    raise exception 'not a member';
  end if;

  select p.author_id into v_author from public.brt_post p where p.id = p_post;
  if public.brt_blocked_pair(auth.uid(), v_author) then
    raise exception 'blocked';
  end if;

  if p_on then
    -- 두 번 눌러도 한 줄이다 (기본키가 막는다)
    insert into public.brt_post_reaction (post_id, user_id)
    values (p_post, auth.uid())
    on conflict do nothing;
  else
    delete from public.brt_post_reaction
    where post_id = p_post and user_id = auth.uid();
  end if;

  return (select count(*)::int from public.brt_post_reaction r where r.post_id = p_post);
end;
$$;

-- ══ 5. 권한 ══
-- 함수를 다시 만들면 ACL이 초기화된다. 빠뜨리면 로그인하지 않은 사람이 부를 수 있다
-- (0010의 교훈). 이번에는 기존 함수 셋을 replace했으므로 그것들도 함께 다시 건다.
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_blocked_pair(uuid,uuid)',
    'brt_block_set(uuid,boolean)',
    'brt_my_blocks()',
    'brt_group_posts(uuid,boolean)',
    'brt_group_qt(uuid)',
    'brt_pray(uuid,boolean)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;

-- 표는 읽기만 연다(제 차단만). 넣고 빼는 것은 함수로만 한다
revoke all on table public.brt_block from anon;
revoke all on table public.brt_block from authenticated;
grant select on table public.brt_block to authenticated;
