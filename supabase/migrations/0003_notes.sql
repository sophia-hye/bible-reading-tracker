-- Bible Reading Tracker — 메모·하이라이트 서버 보관 (FR-22 동기화)
-- 로컬 SQLite(chapter_note / verse_highlight, src/db/schema.ts v3)와 같은 논리 + RLS(본인 행만).
-- Supabase 대시보드 → SQL Editor 에 붙여 실행. 여러 번 실행해도 결과가 같다.
--
-- 읽음 기록과 달리 키에 역본(version)도 회차(cycle)도 없다. 그 장을 두고 적은 생각과
-- 그 구절에 그은 줄은 역본을 바꾸거나 2독을 시작해도 그대로다 (근거: src/domain/note.ts).
--
-- deleted: 행 삭제가 아닌 soft-delete. 기기가 둘일 때 "없음"과 "지웠음"은 다르다 —
-- 지운 사실이 올라가지 않으면 다른 기기가 다음 pull에서 그 메모를 되살린다.
-- 지운 행의 body는 빈 문자열로 둔다 (지웠다는 사실만 남기고 내용은 버린다).

-- ── 장 메모 ──
create table if not exists public.brt_chapter_note (
  user_id uuid not null references auth.users (id) on delete cascade,
  book_order int not null,
  chapter int not null,
  body text not null default '',
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, book_order, chapter)
);

-- ── 절 하이라이트 ──
-- color는 TEXT다. 팔레트를 enum으로 못박으면 나중에 색을 더한 판이 올린 행을
-- 옛 판이 내려받다 깨지고, 서버가 그 색을 거부하면 그 기기의 하이라이트가 영영 못 올라간다.
-- 팔레트 밖 색은 읽는 쪽에서 건너뛴다 (src/db/noteRepo.ts getChapterHighlights).
create table if not exists public.brt_verse_highlight (
  user_id uuid not null references auth.users (id) on delete cascade,
  book_order int not null,
  chapter int not null,
  verse int not null,
  color text not null default '',
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, book_order, chapter, verse)
);

-- pull은 "내 행 중 since 이후 바뀐 것"만 긁는다 — 그 조회가 쓰는 인덱스
create index if not exists idx_brt_chapter_note_user_updated
  on public.brt_chapter_note (user_id, updated_at);
create index if not exists idx_brt_verse_highlight_user_updated
  on public.brt_verse_highlight (user_id, updated_at);

-- ── RLS: 본인 행만 (0001과 같은 규칙) ──
alter table public.brt_chapter_note    enable row level security;
alter table public.brt_verse_highlight enable row level security;

do $$
declare t text;
begin
  foreach t in array array['brt_chapter_note', 'brt_verse_highlight'] loop
    -- 정책 이름이 이미 있으면 create가 실패한다. 다시 실행해도 되게 먼저 버린다.
    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t || '_own', t
    );
  end loop;
end $$;
