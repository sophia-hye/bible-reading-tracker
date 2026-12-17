-- 0008: 메모가 절에 붙는다 (FR-65)
--
-- verse = 0은 장 전체 메모(본문 위 메모 아이콘), 1 이상이면 그 절의 메모.
-- 이미 올라온 메모는 모두 장 전체 메모이므로 0으로 간다.

alter table public.brt_chapter_note
  add column if not exists verse integer not null default 0;

-- 자연 키(기본 키)에 절을 넣는다. upsert가 이 제약을 찾으므로 열 구성이 맞아야 한다.
-- 이미 절이 들어간 키면 아무것도 하지 않는다 — 다시 돌려도 안전해야 한다.
do $$
declare
  key_columns text;
begin
  select string_agg(a.attname, ',' order by k.ord)
    into key_columns
  from pg_constraint c
  join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.brt_chapter_note'::regclass and c.contype = 'p'
  group by c.oid;

  if key_columns is distinct from 'user_id,book_order,chapter,verse' then
    alter table public.brt_chapter_note drop constraint if exists brt_chapter_note_pkey;
    alter table public.brt_chapter_note
      add constraint brt_chapter_note_pkey primary key (user_id, book_order, chapter, verse);
  end if;
end $$;
