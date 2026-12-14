-- 0007: 결제 없이 준 프리미엄 (FR-63)
--
-- 테스터, 교회에 드리는 계정, 사과의 뜻으로 드리는 기간처럼 스토어 결제로는 표현할 수 없는
-- 권한을 적어 둔다. 앱은 이 표를 **읽기만** 한다 — 앱이 스스로에게 프리미엄을 줄 수 있으면
-- 그것은 권한이 아니다. 부여는 콘솔(service role)에서만 한다.

create table if not exists public.brt_premium_grant (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- null이면 기한 없음
  until timestamptz,
  -- 왜 주었는지. 나중에 내역을 설명할 수 있어야 한다
  reason text not null default '',
  granted_at timestamptz not null default now()
);

alter table public.brt_premium_grant enable row level security;

-- 본인 행만, 읽기만. insert/update/delete 정책을 두지 않는다
drop policy if exists brt_premium_grant_own on public.brt_premium_grant;
create policy brt_premium_grant_own
  on public.brt_premium_grant
  for select
  to authenticated
  using (auth.uid() = user_id);

revoke all on public.brt_premium_grant from anon;
-- Supabase는 public 스키마의 새 표에 authenticated 전 권한을 기본으로 준다. RLS가 쓰기를
-- 막고는 있지만(쓰기 정책이 없다), 나중에 정책을 하나 잘못 열면 그대로 쓰기가 뚫린다.
-- 표 권한에서부터 읽기만 남긴다.
revoke all on public.brt_premium_grant from authenticated;
grant select on public.brt_premium_grant to authenticated;
