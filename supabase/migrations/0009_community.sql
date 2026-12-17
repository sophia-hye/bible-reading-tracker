-- 함께 읽는 그룹 · 그룹 리더보드 · 그룹 챌린지 (설계 §5.9 / Plan FR-69·70·71)
--
-- 이 스키마의 중심 판단 하나: **남의 읽음 기록은 아무도 열지 못한다.**
-- 그룹 진행을 보여 주려면 남의 진행을 알아야 하지만, 그렇다고 brt_reading_log를
-- 같은 그룹 사람에게 열어 주면 "누가 몇 월 며칠 몇 시에 무엇을 읽었는지"가 통째로
-- 보인다. 그래서 각자 제 **요약**만 올리고(brt_reading_stat), 같은 그룹인 사람끼리
-- 그 요약만 본다. 그룹은 숫자를 보지만 아무도 남의 하루를 들여다보지 못한다.
--
-- 두 번째 판단: 그룹과 챌린지 모두 **들어온 그 시점의 누적을 기준선으로 박는다**.
-- 기준선이 없으면 이미 천 장을 읽어 둔 사람이 들어오는 순간 달성으로 잡혀, 함께
-- 읽는다는 말이 무너진다.
--
-- 쓰기는 모두 RPC다(만들기·참여·떠나기). 초대 코드를 고르는 쪽도 서버여야 남의
-- 코드를 미리 심어 두고 기다리는 일이 없다.
-- 0001을 적용한 프로젝트에 그대로 얹을 수 있다.

-- ── 그룹 ──
create table if not exists public.brt_group (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- 목표 범위는 앱이 풀어서 장 수로 넘긴다 — 성경 데이터를 SQL에 두 벌로 두지 않는다
  goal_kind text not null default 'whole',
  goal_chapters int not null default 1189,
  goal_days int,
  started_on date not null default current_date,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ── 멤버 (start_chapters = 들어온 그 시점의 누적 장수) ──
create table if not exists public.brt_group_member (
  group_id uuid not null references public.brt_group (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null,
  role text not null default 'member',
  start_chapters int not null default 0,
  joined_at timestamptz default now(),
  primary key (group_id, user_id)
);
create index if not exists idx_brt_group_member_user on public.brt_group_member (user_id);

-- ── 각자 올리는 제 요약 ──
create table if not exists public.brt_reading_stat (
  user_id uuid primary key references auth.users (id) on delete cascade,
  chapters_total int not null default 0,
  chapters_month int not null default 0,
  month text not null default '',
  streak int not null default 0,
  updated_at timestamptz default now()
);

-- ── 그룹 챌린지 ──
create table if not exists public.brt_challenge (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.brt_group (id) on delete cascade,
  title text not null,
  preset text not null default 'custom',
  target_chapters int not null,
  days int not null,
  started_on date not null default current_date,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now()
);
create index if not exists idx_brt_challenge_group on public.brt_challenge (group_id);

create table if not exists public.brt_challenge_member (
  challenge_id uuid not null references public.brt_challenge (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  start_chapters int not null default 0,
  joined_at timestamptz default now(),
  primary key (challenge_id, user_id)
);

-- ── 같은 그룹인지 묻는 두 함수 ──
--
-- security definer인 이유는 권한이 아니라 **재귀**다. brt_group_member의 정책이
-- 제 표를 다시 조회하면 정책이 정책을 부르며 무한히 돈다(Postgres가 오류로 끊는다).
-- 함수 안에서는 정책이 다시 걸리지 않으므로 그 고리가 끊긴다. 대상은 언제나
-- 토큰의 auth.uid()이므로 남의 자리에서 묻는 일은 생기지 않는다.
create or replace function public.brt_is_member(p_group uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.brt_group_member m
    where m.group_id = p_group and m.user_id = auth.uid()
  );
$$;

create or replace function public.brt_shares_group(p_user uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select p_user = auth.uid() or exists (
    select 1
    from public.brt_group_member mine
    join public.brt_group_member theirs on theirs.group_id = mine.group_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user
  );
$$;

-- ── RLS: 읽기만 연다. 쓰기는 아래 RPC로만 ──
alter table public.brt_group            enable row level security;
alter table public.brt_group_member     enable row level security;
alter table public.brt_reading_stat     enable row level security;
alter table public.brt_challenge        enable row level security;
alter table public.brt_challenge_member enable row level security;

drop policy if exists brt_group_read on public.brt_group;
create policy brt_group_read on public.brt_group
  for select to authenticated using (public.brt_is_member(id));

drop policy if exists brt_group_member_read on public.brt_group_member;
create policy brt_group_member_read on public.brt_group_member
  for select to authenticated using (public.brt_is_member(group_id));

-- 제 요약은 제가 쓴다. 보는 것은 같은 그룹인 사람까지
drop policy if exists brt_reading_stat_own on public.brt_reading_stat;
create policy brt_reading_stat_own on public.brt_reading_stat
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists brt_reading_stat_group on public.brt_reading_stat;
create policy brt_reading_stat_group on public.brt_reading_stat
  for select to authenticated using (public.brt_shares_group(user_id));

drop policy if exists brt_challenge_read on public.brt_challenge;
create policy brt_challenge_read on public.brt_challenge
  for select to authenticated using (public.brt_is_member(group_id));

drop policy if exists brt_challenge_member_read on public.brt_challenge_member;
create policy brt_challenge_member_read on public.brt_challenge_member
  for select to authenticated using (
    exists (
      select 1 from public.brt_challenge c
      where c.id = challenge_id and public.brt_is_member(c.group_id)
    )
  );

-- ── 초대 코드 ──
--
-- 헷갈리는 글자를 뺀다(0·O·1·I·L). 코드는 전화로 불러 주고 손으로 옮겨 적는 것이라,
-- 영(0)과 오(O)를 가려야 하는 코드는 그 자리에서 실패한다.
create or replace function public.brt_new_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_try int := 0;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.brt_group g where g.invite_code = v_code);
    v_try := v_try + 1;
    if v_try > 50 then
      raise exception 'could not allocate invite code';
    end if;
  end loop;
  return v_code;
end;
$$;

-- ── 그룹을 만든다. 만든 사람이 첫 멤버이자 리더다 ──
create or replace function public.brt_create_group(
  p_name text,
  p_nickname text,
  p_goal_kind text,
  p_goal_chapters int,
  p_goal_days int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
  v_start int;
  v_count int;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if p_name is null or length(trim(p_name)) = 0 or length(trim(p_name)) > 40 then
    raise exception 'group name required';
  end if;
  if p_nickname is null or length(trim(p_nickname)) = 0 or length(trim(p_nickname)) > 20 then
    raise exception 'nickname required';
  end if;
  if p_goal_chapters is null or p_goal_chapters < 1 or p_goal_chapters > 5000 then
    raise exception 'goal chapters out of range';
  end if;

  -- 한 사람이 열 수 있는 그룹을 묶어 둔다. 막아 두지 않으면 한 계정이 표를 채운다
  select count(*) into v_count
  from public.brt_group_member m
  where m.user_id = v_user and m.role = 'owner';
  if v_count >= 20 then
    raise exception 'too many groups';
  end if;

  select coalesce(s.chapters_total, 0) into v_start
  from public.brt_reading_stat s where s.user_id = v_user;

  insert into public.brt_group (name, invite_code, owner_id, goal_kind, goal_chapters, goal_days)
  values (
    trim(p_name),
    public.brt_new_invite_code(),
    v_user,
    coalesce(p_goal_kind, 'whole'),
    p_goal_chapters,
    p_goal_days
  )
  returning id into v_group;

  insert into public.brt_group_member (group_id, user_id, nickname, role, start_chapters)
  values (v_group, v_user, trim(p_nickname), 'owner', coalesce(v_start, 0));

  return v_group;
end;
$$;

-- ── 초대 코드로 들어간다 ──
--
-- 코드를 모르는 사람에게 그룹은 보이지 않으므로(RLS) 참여는 이 함수로만 된다.
-- 대소문자와 사이의 공백·붙임표는 서버가 지운다 — 손으로 옮겨 적은 코드가
-- 대문자가 아니라고 거절당하는 것은 사람의 잘못이 아니다.
create or replace function public.brt_join_group(p_code text, p_nickname text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
  v_count int;
  v_start int;
  v_clean text;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if p_nickname is null or length(trim(p_nickname)) = 0 or length(trim(p_nickname)) > 20 then
    raise exception 'nickname required';
  end if;

  v_clean := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select g.id into v_group from public.brt_group g where g.invite_code = v_clean;
  if v_group is null then
    raise exception 'invite code not found';
  end if;

  -- 이미 멤버면 이름만 고치고 같은 그룹을 돌려준다 (링크를 두 번 눌러도 안전하다)
  if exists (select 1 from public.brt_group_member m
             where m.group_id = v_group and m.user_id = v_user) then
    update public.brt_group_member
      set nickname = trim(p_nickname)
      where group_id = v_group and user_id = v_user;
    return v_group;
  end if;

  select count(*) into v_count
  from public.brt_group_member m where m.group_id = v_group;
  if v_count >= 300 then
    raise exception 'group is full';
  end if;

  select coalesce(s.chapters_total, 0) into v_start
  from public.brt_reading_stat s where s.user_id = v_user;

  insert into public.brt_group_member (group_id, user_id, nickname, role, start_chapters)
  values (v_group, v_user, trim(p_nickname), 'member', coalesce(v_start, 0));

  return v_group;
end;
$$;

-- ── 그룹을 떠난다 ──
--
-- 리더가 떠나면 가장 먼저 들어온 사람이 리더가 된다. 마지막 한 사람이 떠나면
-- 그룹을 지운다 — 아무도 없는 그룹이 코드를 붙잡고 남아 있을 이유가 없다.
create or replace function public.brt_leave_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_next uuid;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;

  select m.role into v_role
  from public.brt_group_member m
  where m.group_id = p_group and m.user_id = v_user;
  if v_role is null then
    raise exception 'not a member';
  end if;

  delete from public.brt_group_member
  where group_id = p_group and user_id = v_user;

  delete from public.brt_challenge_member cm
  using public.brt_challenge c
  where cm.challenge_id = c.id and c.group_id = p_group and cm.user_id = v_user;

  if v_role = 'owner' then
    select m.user_id into v_next
    from public.brt_group_member m
    where m.group_id = p_group
    order by m.joined_at
    limit 1;

    if v_next is null then
      delete from public.brt_group where id = p_group;
    else
      update public.brt_group_member set role = 'owner'
        where group_id = p_group and user_id = v_next;
      update public.brt_group set owner_id = v_next, updated_at = now()
        where id = p_group;
    end if;
  end if;
end;
$$;

-- ── 내 그룹들 (멤버 수·진행 합계까지 한 번에) ──
create or replace function public.brt_my_groups()
returns table (
  id uuid,
  name text,
  invite_code text,
  goal_kind text,
  goal_chapters int,
  goal_days int,
  started_on date,
  role text,
  nickname text,
  member_count int,
  read_chapters int,
  total_chapters int
)
language sql
security definer
stable
set search_path = public
as $$
  select
    g.id,
    g.name,
    g.invite_code,
    g.goal_kind,
    g.goal_chapters,
    g.goal_days,
    g.started_on,
    me.role,
    me.nickname,
    (select count(*)::int from public.brt_group_member m where m.group_id = g.id),
    (
      select coalesce(sum(
        least(greatest(coalesce(s.chapters_total, 0) - m.start_chapters, 0), g.goal_chapters)
      ), 0)::int
      from public.brt_group_member m
      left join public.brt_reading_stat s on s.user_id = m.user_id
      where m.group_id = g.id
    ),
    (select count(*)::int from public.brt_group_member m where m.group_id = g.id) * g.goal_chapters
  from public.brt_group g
  join public.brt_group_member me on me.group_id = g.id and me.user_id = auth.uid()
  order by me.joined_at;
$$;

-- ── 그룹 멤버와 각자의 요약 ──
--
-- 한 번에 묶어 주는 이유는 PostgREST가 brt_group_member와 brt_reading_stat을
-- 엮지 못하기 때문이다(둘 다 auth.users를 가리킬 뿐 서로를 가리키지 않는다).
-- 멤버가 아닌 사람이 부르면 빈 결과가 아니라 오류를 돌려준다 — "그룹이 비었다"와
-- "너는 볼 수 없다"는 다른 말이고, 앱이 그 둘을 다르게 보여 줘야 한다.
create or replace function public.brt_group_members(p_group uuid)
returns table (
  user_id uuid,
  nickname text,
  role text,
  start_chapters int,
  chapters_total int,
  chapters_month int,
  streak int,
  stat_updated_at timestamptz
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
    m.user_id,
    m.nickname,
    m.role,
    m.start_chapters,
    coalesce(s.chapters_total, 0),
    coalesce(s.chapters_month, 0),
    coalesce(s.streak, 0),
    s.updated_at
  from public.brt_group_member m
  left join public.brt_reading_stat s on s.user_id = m.user_id
  where m.group_id = p_group
  order by m.joined_at;
end;
$$;

-- ── 챌린지 ──
create or replace function public.brt_create_challenge(
  p_group uuid,
  p_title text,
  p_preset text,
  p_target_chapters int,
  p_days int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_challenge uuid;
  v_start int;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;
  if p_title is null or length(trim(p_title)) = 0 or length(trim(p_title)) > 40 then
    raise exception 'title required';
  end if;
  if p_target_chapters is null or p_target_chapters < 1 or p_target_chapters > 5000 then
    raise exception 'target out of range';
  end if;
  if p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'days out of range';
  end if;
  if (select count(*) from public.brt_challenge c where c.group_id = p_group) >= 20 then
    raise exception 'too many challenges';
  end if;

  insert into public.brt_challenge (group_id, title, preset, target_chapters, days, created_by)
  values (p_group, trim(p_title), coalesce(p_preset, 'custom'), p_target_chapters, p_days, v_user)
  returning id into v_challenge;

  -- 만든 사람은 바로 참여한다. 기준선은 지금의 누적이다
  select coalesce(s.chapters_total, 0) into v_start
  from public.brt_reading_stat s where s.user_id = v_user;
  insert into public.brt_challenge_member (challenge_id, user_id, start_chapters)
  values (v_challenge, v_user, coalesce(v_start, 0));

  return v_challenge;
end;
$$;

create or replace function public.brt_join_challenge(p_challenge uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
  v_start int;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;

  select c.group_id into v_group from public.brt_challenge c where c.id = p_challenge;
  if v_group is null or not public.brt_is_member(v_group) then
    raise exception 'not a member';
  end if;
  if exists (select 1 from public.brt_challenge_member cm
             where cm.challenge_id = p_challenge and cm.user_id = v_user) then
    return;
  end if;

  select coalesce(s.chapters_total, 0) into v_start
  from public.brt_reading_stat s where s.user_id = v_user;
  insert into public.brt_challenge_member (challenge_id, user_id, start_chapters)
  values (p_challenge, v_user, coalesce(v_start, 0));
end;
$$;

create or replace function public.brt_group_challenges(p_group uuid)
returns table (
  id uuid,
  title text,
  preset text,
  target_chapters int,
  days int,
  started_on date,
  member_count int,
  joined boolean,
  start_chapters int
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
    c.id,
    c.title,
    c.preset,
    c.target_chapters,
    c.days,
    c.started_on,
    (select count(*)::int from public.brt_challenge_member cm where cm.challenge_id = c.id),
    mine.user_id is not null,
    coalesce(mine.start_chapters, 0)
  from public.brt_challenge c
  left join public.brt_challenge_member mine
    on mine.challenge_id = c.id and mine.user_id = auth.uid()
  where c.group_id = p_group
  order by c.created_at desc;
end;
$$;

-- ── 실행 권한: 로그인한 사람만 ──
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_is_member(uuid)',
    'brt_shares_group(uuid)',
    'brt_new_invite_code()',
    'brt_create_group(text,text,text,int,int)',
    'brt_join_group(text,text)',
    'brt_leave_group(uuid)',
    'brt_my_groups()',
    'brt_group_members(uuid)',
    'brt_create_challenge(uuid,text,text,int,int)',
    'brt_join_challenge(uuid)',
    'brt_group_challenges(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;

-- 코드를 만드는 함수는 앱이 직접 부를 일이 없다 — 그룹 만들기 안에서만 쓰인다
revoke execute on function public.brt_new_invite_code() from authenticated;
