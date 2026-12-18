-- 순위를 쓸지 그룹이 정한다 + 쓰이지 않던 개인 칼럼 제거
--
-- 통독 장 수로 줄을 세우는 것이 교회 그룹에서는 부담이 되기도 한다. 그렇다고 사람마다
-- 켜고 끄게 하면 "저 사람은 왜 안 보이지"가 되고, 읽은 장 수는 어차피 명단에 보이므로
-- 가린 척이 된다. 그래서 **그룹 단위로, 만들 때 한 번** 정한다 - 그 그룹의 문화다.
--
-- 바뀌는 것은 보여 주는 방식이지 공유 범위가 아니다. 읽은 장 수는 전과 같이 구성원에게
-- 보인다(방침 9절 그대로). 순위를 매겨 보여 주느냐만 달라진다.
--
-- brt_profile.leaderboard_visibility는 걷어낸다. 선언만 돼 있고 아무 데서도 읽지 않는데
-- 기본값이 'private'이라, 두면 "비공개가 기본"이라고 잘못 읽힌다. 실제로는 그룹 구성원에게
-- 보인다. 공개 리더보드(private|group|public)는 P3이고, 그때 제 설계로 다시 만든다.

alter table public.brt_group
  add column if not exists show_ranking boolean not null default true;

-- ── 목록: show_ranking을 함께 준다 ──
--
-- returns table이 바뀌므로 지우고 다시 만든다. 다시 만들면 실행 권한이 기본값으로
-- 돌아가 anon이 되살아나므로, 아래에서 다시 거둔다(0010).

drop function if exists public.brt_my_groups();

create function public.brt_my_groups()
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
  total_chapters int,
  show_ranking boolean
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
    (select count(*)::int from public.brt_group_member m where m.group_id = g.id) * g.goal_chapters,
    g.show_ranking
  from public.brt_group g
  join public.brt_group_member me on me.group_id = g.id and me.user_id = auth.uid()
  order by me.joined_at;
$$;

-- ── 만들기: 순위 여부를 받는다 ──
--
-- 인자가 늘어나므로 옛 서명을 지운다. 남겨 두면 같은 이름의 함수가 둘이 되어
-- 어느 쪽이 불릴지 헷갈린다.

drop function if exists public.brt_create_group(text, text, text, int, int);

create function public.brt_create_group(
  p_name text,
  p_nickname text,
  p_goal_kind text,
  p_goal_chapters int,
  p_goal_days int,
  p_show_ranking boolean default true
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

  insert into public.brt_group (
    name, invite_code, owner_id, goal_kind, goal_chapters, goal_days, show_ranking
  )
  values (
    trim(p_name),
    public.brt_new_invite_code(),
    v_user,
    coalesce(p_goal_kind, 'whole'),
    p_goal_chapters,
    p_goal_days,
    coalesce(p_show_ranking, true)
  )
  returning id into v_group;

  insert into public.brt_group_member (group_id, user_id, nickname, role, start_chapters)
  values (v_group, v_user, trim(p_nickname), 'owner', coalesce(v_start, 0));

  return v_group;
end;
$$;

-- ── 쓰이지 않던 개인 칼럼 ──

alter table public.brt_profile drop column if exists leaderboard_visibility;

-- ── 실행 권한 다시 ──
--
-- 지우고 다시 만든 두 함수는 권한이 초기화됐다. anon까지 함께 거둔다.
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_my_groups()',
    'brt_create_group(text,text,text,int,int,boolean)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
