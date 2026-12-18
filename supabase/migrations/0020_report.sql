-- 0020 신고 (FR-38)
--
-- 그룹 안에서 남이 쓴 글을 보여 주는 앱이므로 스토어가 신고 수단을 요구한다.
-- Google Play 'User Generated Content': UGC는 "앱 사용자의 최소한 일부에게 보이는
-- 콘텐츠"이고, 초대·인증으로 범위가 정해진 앱은 콘텐츠와 사용자를 신고할 수 있어야
-- 한다. Apple 심사지침 1.2도 신고 수단과 제때의 응답을 요구한다. 두 정책 모두
-- 비공개 그룹이라는 이유로 면제해 주지 않는다 (2026-12-18 원문 확인).
--
-- 신고를 받는 사람은 지금 운영자(앱을 만든 쪽)다. 그룹 관리자 검토 화면은 아직 없고,
-- 그래서 이 표는 service_role만 읽는다 - 신고한 사람조차 남의 신고를 보지 못한다.
-- 신고 내용에는 "누가 누구를 무엇 때문에"가 들어 있어서, 그룹 관리자에게 열어 주면
-- 그 자체가 새로운 사생활 문제가 된다.
--
-- 주의: 신고된 글의 본문을 함께 박아 둔다. 글쓴이가 지운 뒤에도 무엇을 신고한
-- 것인지 남아야 처리할 수 있기 때문이다 - 방침 6절(보관 기간)에 함께 적는다.

-- ══ 1. 표 ══
create table if not exists public.brt_report (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  -- 신고 대상. 'post'(기도제목) | 'qt'(나눈 QT) | 'user'(사람)
  target text not null check (target in ('post', 'qt', 'user')),
  -- 글 신고면 brt_post.id, 사람 신고면 그 사람의 user_id.
  -- 외래 키를 걸지 않는다: 글이 지워져도 신고는 남아야 처리할 수 있다
  target_id uuid not null,
  author_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.brt_group (id) on delete set null,
  reason text not null,
  note text not null default '',
  -- 신고 당시의 본문 사본. 글쓴이가 지워도 무엇을 신고했는지 남는다
  snapshot text not null default '',
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);

-- 같은 사람이 같은 것을 거듭 신고해도 한 줄만 남는다 - 신고함이 같은 건으로 넘치지 않게
create unique index if not exists brt_report_once
  on public.brt_report (reporter_id, target, target_id);

create index if not exists brt_report_open
  on public.brt_report (status, created_at desc);

alter table public.brt_report enable row level security;

-- 정책을 두지 않는다 = 아무도 못 읽고 못 쓴다. 넣기는 아래 definer 함수로만 한다.
-- (service_role은 RLS를 지나치므로 운영자는 읽을 수 있다.)

-- ══ 2. 신고 넣기 ══
--
-- definer로 두는 이유: 신고하는 사람은 brt_report에 직접 권한이 없고, 신고 대상 글이
-- 제 그룹 것인지 확인하려면 brt_group_member를 읽어야 하는데 그 판정을 클라이언트에
-- 맡길 수 없다.
create or replace function public.brt_report_create(
  p_target text,
  p_target_id uuid,
  p_reason text,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_author uuid;
  v_group uuid;
  v_snapshot text := '';
begin
  if v_me is null then
    raise exception 'auth required';
  end if;

  if p_target = 'user' then
    v_author := p_target_id;
    -- 같은 그룹 사람만 신고할 수 있다. 아무 사용자 id나 넣어 신고함을 채우지 못하게
    select m2.group_id into v_group
    from public.brt_group_member m1
    join public.brt_group_member m2 on m2.group_id = m1.group_id
    where m1.user_id = v_me and m2.user_id = p_target_id
    limit 1;
    if v_group is null then
      raise exception 'not in the same group';
    end if;
  else
    -- 글 신고: 내가 그 그룹에 있어야 하고, 그래야 본문도 떠 온다
    select p.author_id, p.group_id, left(coalesce(p.body, ''), 2000)
      into v_author, v_group, v_snapshot
    from public.brt_post p
    join public.brt_group_member m on m.group_id = p.group_id and m.user_id = v_me
    where p.id = p_target_id;
    if v_author is null then
      raise exception 'post not found';
    end if;
  end if;

  if v_author = v_me then
    raise exception 'cannot report own content';
  end if;

  insert into public.brt_report
    (reporter_id, target, target_id, author_id, group_id, reason, note, snapshot)
  values
    (v_me, p_target, p_target_id, v_author, v_group,
     left(btrim(coalesce(p_reason, 'other')), 40),
     left(btrim(coalesce(p_note, '')), 500),
     v_snapshot)
  -- 거듭 누르면 사유와 설명만 새로 쓴다 - 두 번째 신고가 오류로 보이면 안 된다
  on conflict (reporter_id, target, target_id) do update
    set reason = excluded.reason,
        note = excluded.note,
        created_at = now();
end;
$$;

-- ══ 3. 권한 ══
-- 함수를 다시 만들면 ACL이 초기화된다. 빠뜨리면 로그인하지 않은 사람이 부를 수 있다
-- (0010의 교훈).
revoke all on function public.brt_report_create(text, uuid, text, text) from public;
revoke execute on function public.brt_report_create(text, uuid, text, text) from anon;
grant execute on function public.brt_report_create(text, uuid, text, text) to authenticated;

-- 표 자체는 아무에게도 열지 않는다. anon·authenticated 모두 RLS와 권한 양쪽으로 막힌다
revoke all on table public.brt_report from anon;
revoke all on table public.brt_report from authenticated;
