-- 순위를 쓰지 않는 그룹에서는 장 수를 서버가 감추고, 읽었는지만 알려 준다
--
-- 0014는 순위 화면만 내렸다. 그러나 읽은 장 수는 명단에 그대로 남아 있었으니,
-- "순위를 안 쓴다"가 비교를 없애지는 못했다. 숫자가 거기 있으면 사람은 비교한다.
--
-- 그래서 순위를 쓰지 않는 그룹에서는 **서버가 장 수를 주지 않는다.** 화면에서만
-- 가리면 API로는 그대로 나가므로 비공개가 아니다 - 감추려면 서버에서 감춰야 한다.
--
-- 대신 "오늘 읽었는지"를 준다. 서로 격려하기에는 그것으로 충분하고, 몇 장을 읽었는지는
-- 알 필요가 없다. 참여는 나누고 분량은 견주지 않는다.
--
-- 날짜 기준은 앱과 같은 UTC다(src/domain/day.ts, current_date).

alter table public.brt_reading_stat
  add column if not exists last_read_on date;

-- ── 명단 ──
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
  read_today boolean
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
    -- 기준선도 장 수다. 순위를 안 쓰면 이것도 내보내지 않는다
    case when v_ranking then m.start_chapters else 0 end,
    case when v_ranking then coalesce(s.chapters_total, 0) else 0 end,
    case when v_ranking then coalesce(s.chapters_month, 0) else 0 end,
    case when v_ranking then coalesce(s.streak, 0) else 0 end,
    s.updated_at,
    coalesce(s.last_read_on, '1970-01-01'::date) = current_date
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
