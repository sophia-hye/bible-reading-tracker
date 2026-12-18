-- Bible Reading Tracker — QT 서버 보관과 그룹 나눔 (FR-30, 계획 2.56)
-- 로컬 SQLite(qt_entry, src/db/schema.ts v5)와 같은 논리 + RLS(본인 행만).
-- Supabase 대시보드 → SQL Editor 에 붙여 실행. 여러 번 실행해도 결과가 같다.
--
-- QT는 혼자 쓰는 것이 먼저고 그룹 공유는 선택이다. 그래서 brt_post에 담을 수 없었다 —
-- 그 표는 group_id가 not null이라 그룹 없이 쓴 글을 받을 자리가 없다. 개인 QT는 이
-- 제 표에 두고(소유자만 읽는 RLS), 나눌 때 비로소 brt_post에 kind='qt'로 사본이 간다.
--
-- 왜 하루 한 편인지, 왜 verse_ref가 자유 문자열인지는 src/domain/qt.ts에 적어 두었다.
--
-- deleted: 행 삭제가 아닌 soft-delete (0003과 같은 이유) — 기기가 둘일 때 "없음"과
-- "지웠음"은 다르다. 지운 행은 body·verse_ref를 비워 둔다.

-- ══ 1. 개인 QT ══

create table if not exists public.brt_qt (
  user_id uuid not null references auth.users (id) on delete cascade,
  qt_on date not null,
  verse_ref text not null default '',
  body text not null default '',
  -- 나눈 그룹. null이면 혼자 쓴 글이다.
  -- on delete set null: 그룹이 없어져도 내 글은 내게 남는다. 나눈 표시만 풀린다
  shared_group_id uuid references public.brt_group (id) on delete set null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, qt_on)
);

-- pull은 "내 행 중 since 이후 바뀐 것"만 긁는다 — 그 조회가 쓰는 인덱스
create index if not exists idx_brt_qt_user_updated
  on public.brt_qt (user_id, updated_at);

alter table public.brt_qt enable row level security;

do $$
begin
  -- 정책 이름이 이미 있으면 create가 실패한다. 다시 실행해도 되게 먼저 버린다
  drop policy if exists brt_qt_own on public.brt_qt;
  create policy brt_qt_own on public.brt_qt
    for all to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

  -- 정책이 authenticated 전용이라 anon에게는 어차피 보일 행이 없지만, 표 권한 자체를
  -- 거둔다. Supabase는 public 스키마의 새 표에 anon 권한을 기본으로 내준다 —
  -- 정책 한 줄이 잘못 바뀌는 날 그 권한이 유일한 방벽이 된다 (0010에서 배운 것)
  revoke all on public.brt_qt from anon;
end $$;

-- ══ 2. 나눈 QT가 커뮤니티에 설 자리 (0012의 brt_post를 넓힌다) ══

-- kind 검사를 넓힌다. 0012에 "나눔 글을 더할 때 이 검사만 넓힌다"고 적어 둔 자리다
alter table public.brt_post drop constraint if exists brt_post_kind_check;
alter table public.brt_post
  add constraint brt_post_kind_check check (kind in ('prayer', 'qt'));

-- QT는 기도제목보다 긴 글이다(src/domain/qt.ts: 5000자). 1000자 검사를 그대로 두면
-- 긴 QT는 나눌 수 없다. 기도제목 쪽 상한은 brt_create_post가 그대로 1000으로 지킨다
alter table public.brt_post drop constraint if exists brt_post_body_check;
alter table public.brt_post
  add constraint brt_post_body_check check (length(btrim(body)) between 1 and 5000);

-- 나눈 QT가 어느 구절의, 어느 날 묵상인지. 기도제목에는 없는 값이라 기본값을 둔다
alter table public.brt_post add column if not exists verse_ref text not null default '';
alter table public.brt_post add column if not exists qt_on date;

-- ══ 3. 기도제목 목록이 QT를 섞지 않게 ══
--
-- 0012의 brt_group_posts는 kind를 보지 않았다 — 그때는 기도제목뿐이었으니까. 지금 그대로
-- 두면 나눈 QT가 기도제목 목록에 끼어 중보 단추까지 달고 나타난다. 같은 서명이라
-- create or replace로 되지만, **함수를 다시 만들면 ACL이 초기화되어 anon이 돌아온다** —
-- 그래서 아래에서 다시 거둔다 (0010에서 배운 것).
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
    and p.kind = 'prayer'
    -- 만료일 당일까지는 보인다. 앱의 isArchived와 같은 기준이다
    and (p_include_archived or p.expires_on is null or p.expires_on >= current_date)
  order by p.created_at desc;
end;
$$;

-- ══ 4. QT 나누기와 나눈 QT 읽기 ══

/*
  QT를 그룹에 올린다.

  brt_create_post를 넓히지 않고 따로 둔 이유: 그 함수는 만료일을 받고 1000자를 지키는데,
  QT에는 만료일이 없고(기도제목은 응답되면 내리지만 묵상은 그날의 기록이다) 길이도 다르다.
  한 함수에 두 글의 규칙을 섞으면 어느 쪽 규칙인지 읽히지 않는다.

  하루 한 편이라 같은 날 두 번 나누면 앞 글을 고친 것으로 본다 — 로컬 qt_entry와 같은
  판단이다. 두 번 눌러 같은 글이 두 번 서지 않게 하는 것이기도 하다.
*/
create or replace function public.brt_share_qt(
  p_group uuid,
  p_body text,
  p_verse_ref text default '',
  p_qt_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text;
  v_ref text;
  v_on date;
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
  if length(v_body) > 5000 then
    raise exception 'body too long';
  end if;

  v_ref := left(btrim(coalesce(p_verse_ref, '')), 80);
  v_on := coalesce(p_qt_on, current_date);

  -- 같은 날 QT를 이미 나눴으면 그 글을 고친다
  update public.brt_post
     set body = v_body,
         verse_ref = v_ref,
         updated_at = now()
   where group_id = p_group
     and author_id = auth.uid()
     and kind = 'qt'
     and qt_on = v_on
  returning id into v_id;

  if v_id is null then
    insert into public.brt_post (group_id, author_id, kind, body, verse_ref, qt_on)
    values (p_group, auth.uid(), 'qt', v_body, v_ref, v_on)
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

/*
  그룹에 나눈 QT 목록.

  기도제목과 달리 중보 수를 세지 않는다 — 묵상은 기도를 부탁하는 글이 아니다. 만료일도
  보지 않는다: 그날의 기록이라 지워지기 전까지 남는다.
*/
create or replace function public.brt_group_qt(p_group uuid)
returns table (
  id uuid,
  author_id uuid,
  author_nickname text,
  verse_ref text,
  body text,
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
    p.verse_ref,
    p.body,
    p.qt_on,
    p.created_at
  from public.brt_post p
  left join public.brt_group_member m
    on m.group_id = p.group_id and m.user_id = p.author_id
  where p.group_id = p_group
    and p.kind = 'qt'
  order by coalesce(p.qt_on, p.created_at::date) desc, p.created_at desc;
end;
$$;

-- ══ 5. 권한 — 다시 만든 함수와 새 함수 모두 ══
--
-- drop/create뿐 아니라 create or replace도 함수의 ACL을 초기화한다. revoke를 빠뜨리면
-- 로그인하지 않은 사람이 그룹 글을 부를 수 있다 (0010에서 실제로 그랬다).
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_group_posts(uuid,boolean)',
    'brt_share_qt(uuid,text,text,date)',
    'brt_group_qt(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
