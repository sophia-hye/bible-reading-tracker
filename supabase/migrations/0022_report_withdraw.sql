-- 0022 신고 철회와 감추기 (FR-38)
--
-- 0020에서 신고를 넣을 때 두 가지를 빠뜨렸다.
--
-- 1) **철회할 길이 없었다.** 잘못 눌렀거나 오해였던 신고를 거둘 수 없으면, 신고 단추를
--    누르는 일 자체가 부담이 된다. 차단은 풀 수 있는데 신고만 못 거두는 것도 어긋난다.
--
-- 2) **감추기가 기기 메모리에만 있었다.** 신고하면 그 글이 화면에서 사라지지만 앱을
--    다시 켜면 되살아났다(communityStore의 hidden은 저장되지 않는다). 신고한 사람에게는
--    "신고했는데 왜 또 보이지"로 읽힌다. 차단처럼 서버가 걸러야 한다.
--
-- 그래서 거르는 조건을 하나로 묶는다: 차단한 사이이거나, 내가 그 글을 신고했거나.
-- **사람 신고는 글을 감추지 않는다** - 사람을 신고만 하고 차단하지 않았다면 그 사람 글을
-- 계속 보겠다는 뜻이다. 감추려면 차단이 있다. 신고와 차단의 일을 섞지 않는다.

-- ══ 1. 철회 ══
--
-- 조건 없이 지운다. 이 표는 운영 기록이 아니라 접수함이고, 처리한 건은 운영자가 따로
-- 남긴다. 상태를 따져 가며 어떤 건 못 거두게 하면, 거두지 못하는 까닭을 사용자에게
-- 설명할 길이 없다(처리 상태를 보여 주지 않기로 했으므로).
create or replace function public.brt_report_withdraw(p_target text, p_target_id uuid)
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

  delete from public.brt_report
  where reporter_id = v_me
    and target = p_target
    and target_id = p_target_id;
end;
$$;

-- ══ 2. 내가 신고한 것들 ══
--
-- 철회하려면 목록이 있어야 한다 - 신고한 글은 이미 감춰져서 그 자리로 되돌아갈 수 없다.
-- 본문은 신고 당시의 사본을 쓴다(0020). 글쓴이가 지운 뒤에도 무엇이었는지 보여야 한다.
create or replace function public.brt_my_reports()
returns table (
  target text,
  target_id uuid,
  reason text,
  note text,
  snapshot text,
  author_nickname text,
  created_at timestamptz
)
language sql
security definer
stable
set search_path = public
as $$
  select
    r.target,
    r.target_id,
    r.reason,
    r.note,
    r.snapshot,
    (select m.nickname
       from public.brt_group_member m
      where m.user_id = r.author_id and m.group_id = r.group_id
      limit 1),
    r.created_at
  from public.brt_report r
  where r.reporter_id = auth.uid()
  order by r.created_at desc;
$$;

-- ══ 3. 감추기 판정 ══
--
-- 차단(0021)과 신고를 한 군데서 본다. 글 목록·QT 목록 두 군데가 같은 판정을 써야 하고,
-- 복사해 두면 한 군데만 고치는 날이 온다.
create or replace function public.brt_post_hidden(p_post uuid, p_author uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.brt_blocked_pair(auth.uid(), p_author)
    or exists (
      select 1 from public.brt_report r
      where r.reporter_id = auth.uid()
        and r.target_id = p_post
        -- 'post'와 'qt' 둘 다 글이다. 'user'는 글을 감추지 않는다
        and r.target in ('post', 'qt')
    );
$$;

-- ══ 4. 목록에 끼워 넣는다 ══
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
    -- 차단했거나 내가 신고한 글은 내려보내지 않는다 (0021·0022)
    and not public.brt_post_hidden(p.id, p.author_id)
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
    -- 차단했거나 내가 신고한 글은 내려보내지 않는다 (0021·0022)
    and not public.brt_post_hidden(p.id, p.author_id)
  order by coalesce(p.qt_on, p.created_at::date) desc, p.created_at desc;
end;
$$;

-- ══ 5. 권한 ══
-- 함수를 다시 만들면 ACL이 초기화된다 (0010의 교훈)
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_report_withdraw(text,uuid)',
    'brt_my_reports()',
    'brt_post_hidden(uuid,uuid)',
    'brt_group_posts(uuid,boolean)',
    'brt_group_qt(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
