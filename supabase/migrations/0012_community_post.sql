-- 기도제목과 중보 (Plan FR-33)
--
-- 중심 판단 하나: **글은 그룹 밖으로 나가지 않는다.** 기도제목에는 건강, 가족, 일자리
-- 같은 것이 적힌다. 그룹 하나에 묶인 사람끼리만 읽고, 그룹을 나가면 더는 읽지 못한다.
-- 공개 피드도, 그룹을 건너뛰는 조회도 두지 않는다.
--
-- 두 번째 판단: **오래된 기도제목은 목록에서 내린다.** 지우지는 않는다 — 글마다 만료일을
-- 두고, 지나면 기본 조회에서 빠진다. 기간을 안 정한 글은 남는다. 만료일은 앱이 계산해서
-- 넘긴다(src/domain/post.ts) — 날짜 규칙을 SQL에 두 벌로 두지 않는다.
--
-- 세 번째 판단: **중보는 사람 수로 센다.** (post_id, user_id, kind)를 기본키로 두어
-- 한 사람이 여러 번 눌러도 한 줄이다. 횟수를 세면 한 사람이 숫자를 올릴 수 있다.
--
-- 쓰기는 모두 RPC다. 표에는 읽기 정책만 둔다.
-- 0009를 적용한 프로젝트에 그대로 얹을 수 있다.

-- ── 글 ──

create table if not exists public.brt_post (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.brt_group (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  -- 지금은 기도제목뿐이다. 나눔 글을 더할 때 이 검사만 넓힌다
  kind text not null default 'prayer' check (kind in ('prayer')),
  body text not null check (length(btrim(body)) between 1 and 1000),
  -- null이면 목록에서 내려가지 않는다
  expires_on date,
  -- null이면 아직 응답을 표시하지 않았다
  answered_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 그룹 글을 최신순으로 긁는 것이 유일한 조회 모양이다
create index if not exists brt_post_group_idx
  on public.brt_post (group_id, created_at desc);

create table if not exists public.brt_post_reaction (
  post_id uuid not null references public.brt_post (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null default 'pray' check (kind in ('pray')),
  created_at timestamptz not null default now(),
  -- 한 사람 한 글에 한 번. 중복 집계를 코드가 아니라 표가 막는다
  primary key (post_id, user_id, kind)
);

alter table public.brt_post enable row level security;
alter table public.brt_post_reaction enable row level security;

-- ── 읽기 정책: 같은 그룹인 사람만 ──

-- 리액션 표에서 그룹을 알려면 글을 한 번 거쳐야 한다
create or replace function public.brt_post_visible(p_post uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.brt_post p
    where p.id = p_post and public.brt_is_member(p.group_id)
  );
$$;

drop policy if exists brt_post_read on public.brt_post;
create policy brt_post_read on public.brt_post
  for select to authenticated using (public.brt_is_member(group_id));

drop policy if exists brt_post_reaction_read on public.brt_post_reaction;
create policy brt_post_reaction_read on public.brt_post_reaction
  for select to authenticated using (public.brt_post_visible(post_id));

-- 쓰기 정책은 두지 않는다 — insert·update·delete는 아래 RPC로만 간다

-- ── 글쓰기 ──

create or replace function public.brt_create_post(
  p_group uuid,
  p_body text,
  p_expires_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;

  v_body := btrim(coalesce(p_body, ''));
  if v_body = '' then
    raise exception 'empty body';
  end if;
  if length(v_body) > 1000 then
    raise exception 'body too long';
  end if;

  -- 지난 날짜를 만료일로 받으면 쓰자마자 사라진다. 앱이 막지만 서버도 막는다
  if p_expires_on is not null and p_expires_on < current_date then
    raise exception 'expiry in the past';
  end if;

  insert into public.brt_post (group_id, author_id, body, expires_on)
  values (p_group, auth.uid(), v_body, p_expires_on)
  returning id into v_id;

  return v_id;
end;
$$;

-- ── 목록 ──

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
  -- 글쓴이가 그룹을 나갔으면 닉네임이 없다. 글은 남으므로 left join이다
  left join public.brt_group_member m
    on m.group_id = p.group_id and m.user_id = p.author_id
  where p.group_id = p_group
    -- 만료일 당일까지는 보인다. 앱의 isArchived와 같은 기준이다
    and (p_include_archived or p.expires_on is null or p.expires_on >= current_date)
  order by p.created_at desc;
end;
$$;

-- ── 중보 ──

create or replace function public.brt_pray(p_post uuid, p_on boolean)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.brt_post_visible(p_post) then
    raise exception 'not a member';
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

-- ── 응답됨 ──

create or replace function public.brt_answer_post(p_post uuid, p_answered boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_author uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select author_id into v_author from public.brt_post where id = p_post;
  if v_author is null then
    raise exception 'no such post';
  end if;
  -- 응답을 표시하는 것은 올린 사람만 할 수 있다. 남의 기도에 답이 왔다고 정하지 못한다
  if v_author <> auth.uid() then
    raise exception 'not the author';
  end if;

  update public.brt_post
  set answered_on = case when p_answered then current_date else null end,
      updated_at = now()
  where id = p_post;
end;
$$;

-- ── 지우기 ──

create or replace function public.brt_delete_post(p_post uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author uuid;
  v_group uuid;
  v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select author_id, group_id into v_author, v_group
  from public.brt_post where id = p_post;
  if v_author is null then
    raise exception 'no such post';
  end if;

  select owner_id into v_owner from public.brt_group where id = v_group;

  -- 올린 사람이 지운다. 방장도 지울 수 있다 — 그룹에 올라온 글을 책임지는 자리다
  if auth.uid() <> v_author and auth.uid() is distinct from v_owner then
    raise exception 'not allowed';
  end if;

  delete from public.brt_post where id = p_post;
end;
$$;

-- ── 실행 권한: 로그인한 사람만 ──
--
-- public에서 거둬들이는 것만으로는 부족하다. Supabase가 public 스키마의 함수마다
-- anon·authenticated에게 EXECUTE를 기본 권한으로 따로 주므로 anon도 함께 거둔다(0010).
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_post_visible(uuid)',
    'brt_create_post(uuid,text,date)',
    'brt_group_posts(uuid,boolean)',
    'brt_pray(uuid,boolean)',
    'brt_answer_post(uuid,boolean)',
    'brt_delete_post(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
