-- Bible Reading Tracker — 개인 설정 서버 보관 (FR-12 멀티기기 동기화의 빠진 조각)
-- 로컬 AsyncStorage(lib/settings.ts)와 같은 내용 + RLS(본인 행만).
-- Supabase 대시보드 → SQL Editor 에 붙여 실행. 여러 번 실행해도 결과가 같다.
--
-- 읽음 기록·메모·하이라이트와 달리 **계정마다 한 행**이다. 설정은 서로 맞물려 있어서
-- 행으로 쪼개면 목표 범위만 새 기기 것, 기간은 옛 기기 것으로 섞인 목표가 생긴다.
-- 그래서 키는 user_id 하나뿐이고, 늦게 고친 쪽이 통째로 이긴다(LWW, lib/settingsSync.ts).
--
-- settings는 jsonb다. 열을 하나씩 박으면 설정을 하나 더할 때마다 마이그레이션이 필요하고,
-- 그동안 옛 판이 깔린 기기는 모르는 열 때문에 업서트가 통째로 거부된다. 앱이 모르는 열쇠는
-- 읽는 쪽에서 걸러낸다(SYNCED_FIELDS). 기기의 것(말·온보딩·캐시 번호)은 애초에 올라오지 않는다.

create table if not exists public.brt_user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 커서로 긁지 않고 제 행 하나만 집어 오므로 user_id(기본키) 말고 따로 둘 인덱스가 없다.

alter table public.brt_user_settings enable row level security;

do $$
begin
  -- 정책 이름이 이미 있으면 create가 실패한다. 다시 실행해도 되게 먼저 버린다.
  drop policy if exists brt_user_settings_own on public.brt_user_settings;
  create policy brt_user_settings_own on public.brt_user_settings
    for all to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
end $$;
