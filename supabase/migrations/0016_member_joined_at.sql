-- 명단이 가입 시각을 함께 준다 — 새로 들어온 사람을 알아보기 위해
--
-- 교회 그룹에서는 누가 새로 왔는지가 환영할 거리다. 명단에 표를 붙이려면 언제 들어왔는지를
-- 알아야 하는데, 지금은 `joined_at`을 정렬에만 쓰고 내보내지 않는다.
--
-- 기기 시계 대신 이 값을 쓴다. "언제 마지막으로 봤는가"를 기기 시각으로 적으면 시계가
-- 어긋날 때 이미 본 사람이 다시 새 사람이 되는데, 가입 시각끼리 견주면 전부 서버가 찍은
-- 값이라 그런 일이 없다(src/domain/newMembers.ts).
--
-- 순위를 쓰지 않는 그룹에서도 이 값은 감추지 않는다. 읽은 분량이 아니라 명단에 이미
-- 보이는 사실이고, 방침 9절도 '그룹에 들어온 시각'을 보이는 것으로 적고 있다.
--
-- returns table이 바뀌므로 지우고 다시 만든다 → 실행 권한이 초기화되므로 아래에서
-- anon까지 다시 거둔다(0010).

drop function if exists public.brt_group_members(uuid);

create function public.brt_group_members(p_group uuid)
returns table (
  user_id uuid,
  nickname text,
  role text,
  start_chapters int,
  chapters_total int,
  chapters_month int,
  streak int,
  stat_updated_at timestamptz,
  read_today boolean,
  joined_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare v_ranking boolean;
begin
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;

  select g.show_ranking into v_ranking from public.brt_group g where g.id = p_group;
  v_ranking := coalesce(v_ranking, true);

  return query
  select
    m.user_id,
    m.nickname,
    m.role,
    case when v_ranking then m.start_chapters else 0 end,
    case when v_ranking then coalesce(s.chapters_total, 0) else 0 end,
    case when v_ranking then coalesce(s.chapters_month, 0) else 0 end,
    case when v_ranking then coalesce(s.streak, 0) else 0 end,
    s.updated_at,
    coalesce(s.last_read_on, '1970-01-01'::date) = current_date,
    m.joined_at
  from public.brt_group_member m
  left join public.brt_reading_stat s on s.user_id = m.user_id
  where m.group_id = p_group
  order by m.joined_at;
end;
$$;

-- ── 실행 권한 다시 ──
do $$
declare fn text;
begin
  foreach fn in array array['brt_group_members(uuid)'] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
