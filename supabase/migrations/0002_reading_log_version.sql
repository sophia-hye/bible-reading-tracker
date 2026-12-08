-- Bible Reading Tracker — 읽음 기록에 역본(version) 차원 추가
-- 개역한글로 읽은 장은 WEB에서는 아직 안 읽은 장이다. 그래서 역본이 자연 키에 들어간다.
-- 로컬 SQLite 스키마 v2(src/db/schema.ts)와 같은 논리. Supabase 대시보드 → SQL Editor 에 붙여 실행.
--
-- 옛 행의 역본은 서버가 알 수 없다. 설정(어느 역본을 보고 있었는지)은 기기에만 있고,
-- 서버가 임의로 'KRV'라고 적으면 WEB을 읽던 사용자의 기록이 엉뚱한 역본으로 둔갑한다.
-- 그래서 로컬과 똑같이 빈 문자열('')을 '모르는 역본' 표시로 쓴다.
-- 기기가 claimLegacyVersion으로 제 역본을 확정해 올려 보내면 제대로 된 행이 생기고,
-- '' 행은 클라이언트가 내려받을 때 건너뛴다(lib/remote/supabaseRemote.ts).
-- 모든 단계는 여러 번 실행해도 결과가 같다.

-- ── 장별 읽음 기록 ──
alter table public.brt_reading_log add column if not exists version text;
update public.brt_reading_log set version = '' where version is null;
alter table public.brt_reading_log
  alter column version set default '',
  alter column version set not null;

alter table public.brt_reading_log
  drop constraint if exists brt_reading_log_user_id_cycle_book_order_chapter_key;
alter table public.brt_reading_log
  drop constraint if exists brt_reading_log_natural_key;
alter table public.brt_reading_log
  add constraint brt_reading_log_natural_key
  unique (user_id, version, cycle, book_order, chapter);

-- ── 절 단위 기록 ──
alter table public.brt_verse_log add column if not exists version text;
update public.brt_verse_log set version = '' where version is null;
alter table public.brt_verse_log
  alter column version set default '',
  alter column version set not null;

alter table public.brt_verse_log
  drop constraint if exists brt_verse_log_user_id_cycle_book_order_chapter_verse_key;
alter table public.brt_verse_log
  drop constraint if exists brt_verse_log_natural_key;
alter table public.brt_verse_log
  add constraint brt_verse_log_natural_key
  unique (user_id, version, cycle, book_order, chapter, verse);

-- ── 회독 진행 상태 — 회차도 역본별이다 ──
alter table public.brt_reading_cycle add column if not exists version text;
update public.brt_reading_cycle set version = '' where version is null;
alter table public.brt_reading_cycle
  alter column version set default '',
  alter column version set not null;

alter table public.brt_reading_cycle
  drop constraint if exists brt_reading_cycle_pkey;
alter table public.brt_reading_cycle
  add constraint brt_reading_cycle_pkey primary key (user_id, version);

-- ── 진행률 RPC: 역본을 받아 그 역본의 현재 회차만 센다 ──
-- 인자가 바뀌므로 옛 시그니처를 먼저 버린다. 역본 기본값은 두지 않는다 —
-- 빠뜨린 호출이 조용히 개역한글 숫자를 받으면 WEB만 읽는 사용자에게 남의 진도가 보인다.
drop function if exists public.brt_progress_summary(uuid);
drop function if exists public.brt_progress_summary(uuid, text);

-- security invoker: RLS("본인 행만", 0001)가 호출자 기준으로 걸린다.
-- definer로 두면 인자로 받은 p_user가 누구든 그 사람의 진도를 돌려주므로
-- 로그인한 아무나 남의 숫자를 읽을 수 있다. auth.uid() 비교도 함께 둬서
-- 혹시 RLS가 꺼져도 남의 행이 새지 않게 한다.
-- search_path를 못박아 함수 안의 이름 해석이 호출자 설정에 흔들리지 않게 한다.
create or replace function public.brt_progress_summary(p_user uuid, p_version text)
returns table (total int, read int, ot_read int, nt_read int)
language sql
security invoker
set search_path = public, pg_temp
as $$
  select 1189,
    count(*) filter (where rl.read)::int,
    count(*) filter (where rl.read and rl.book_order <= 39)::int,
    count(*) filter (where rl.read and rl.book_order >= 40)::int
  from public.brt_reading_log rl
  left join public.brt_reading_cycle rc
    on rc.user_id = rl.user_id and rc.version = rl.version
  where rl.user_id = p_user and rl.user_id = auth.uid() and rl.version = p_version
    -- 현재 회차는 회차 행이 있으면 그것을, 없으면 기록에서 직접 센다.
    -- 지금 클라이언트는 brt_reading_cycle을 올리지 않으므로 거의 늘 아래쪽이다.
    -- 1로 고정하면 3회독 중인 사람이 1회차 1,189장으로 "100%"를 받는다(DM-6과 같은 함정).
    and rl.cycle = coalesce(
      rc.current_cycle,
      (select max(l.cycle) from public.brt_reading_log l
        where l.user_id = p_user and l.version = p_version)
    );
$$;
