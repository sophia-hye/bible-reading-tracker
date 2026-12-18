-- QT를 여섯 칸으로 넓힌다 (FR-30, 계획 2.58)
--
-- 말씀 구절 / 제목 / 요약 / 묵상 / 적용하기 / 기도하기. 0017은 구절과 묵상 둘뿐이었다.
-- body가 묵상인 까닭은 src/domain/qt.ts의 QtFields에 적어 두었다.
--
-- 0017을 고치지 않고 새 파일로 둔다 - 0017은 이미 적용돼 있다.

-- ══ 1. 개인 QT ══
-- 네 칸 모두 nullable이다: 0018 전에 올라간 행을 되짚어 채우지 않는다.
-- 앱은 null을 빈 문자열로 읽는다(supabaseRemote의 pullQtEntries).

alter table public.brt_qt add column if not exists title text;
alter table public.brt_qt add column if not exists summary text;
alter table public.brt_qt add column if not exists application text;
alter table public.brt_qt add column if not exists prayer text;

-- ══ 2. 나눈 QT ══
-- brt_post는 기도제목과 함께 쓰는 표라 기도제목 행에서는 이 칸들이 null로 남는다.

alter table public.brt_post add column if not exists title text;
alter table public.brt_post add column if not exists summary text;
alter table public.brt_post add column if not exists application text;
alter table public.brt_post add column if not exists prayer text;

-- ══ 3. 나누기 ══
-- 인자가 늘어 서명이 바뀐다. 먼저 옛 함수를 지운다 - 인자 목록이 다르면
-- create or replace가 같은 이름의 함수를 하나 더 만들고, 앱이 어느 쪽을 부를지
-- 모호해진다.
drop function if exists public.brt_share_qt(uuid, text, text, date);

create or replace function public.brt_share_qt(
  p_group uuid,
  p_body text,
  p_verse_ref text default '',
  p_title text default '',
  p_summary text default '',
  p_application text default '',
  p_prayer text default '',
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
  v_title text;
  v_summary text;
  v_application text;
  v_prayer text;
  v_on date;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not public.brt_is_member(p_group) then
    raise exception 'not a member';
  end if;

  -- 묵상은 있어야 한다. 혼자 쓸 때는 제목만 적어 두어도 남지만(isQtEmpty),
  -- 그룹에 올리는 글은 읽을 거리가 있어야 한다 - brt_post도 빈 본문을 받지 않는다
  v_body := btrim(coalesce(p_body, ''));
  if v_body = '' then
    raise exception 'empty body';
  end if;
  if length(v_body) > 5000 then
    raise exception 'body too long';
  end if;

  v_ref := left(btrim(coalesce(p_verse_ref, '')), 80);
  v_title := left(btrim(coalesce(p_title, '')), 80);
  v_summary := left(btrim(coalesce(p_summary, '')), 500);
  v_application := left(btrim(coalesce(p_application, '')), 2000);
  v_prayer := left(btrim(coalesce(p_prayer, '')), 2000);
  v_on := coalesce(p_qt_on, current_date);

  -- 하루 한 편이다 - 같은 날 다시 나누면 앞 글을 고친다 (두 번 눌러도 하나)
  update public.brt_post
     set body = v_body,
         verse_ref = v_ref,
         title = v_title,
         summary = v_summary,
         application = v_application,
         prayer = v_prayer,
         updated_at = now()
   where group_id = p_group
     and author_id = auth.uid()
     and kind = 'qt'
     and qt_on = v_on
  returning id into v_id;

  if v_id is null then
    insert into public.brt_post
      (group_id, author_id, kind, body, verse_ref, title, summary, application, prayer, qt_on)
    values
      (p_group, auth.uid(), 'qt', v_body, v_ref, v_title, v_summary,
       v_application, v_prayer, v_on)
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

-- ══ 4. 나눈 QT 읽기 ══
-- returns table이 바뀌므로 drop이 필요하다 (create or replace로는 안 된다).
drop function if exists public.brt_group_qt(uuid);

create function public.brt_group_qt(p_group uuid)
returns table (
  id uuid,
  author_id uuid,
  author_nickname text,
  verse_ref text,
  title text,
  summary text,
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
    p.verse_ref,
    coalesce(p.title, ''),
    coalesce(p.summary, ''),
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
  order by coalesce(p.qt_on, p.created_at::date) desc, p.created_at desc;
end;
$$;

-- ══ 5. 권한 ══
-- 함수를 다시 만들면 ACL이 초기화된다. 빠뜨리면 로그인하지 않은 사람이 부를 수 있다
-- (0010의 교훈). brt_qt의 새 칸은 표 단위 권한이라 따로 거둘 것이 없다.
do $$
declare fn text;
begin
  foreach fn in array array[
    'brt_share_qt(uuid,text,text,text,text,text,text,date)',
    'brt_group_qt(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('revoke execute on function public.%s from anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
