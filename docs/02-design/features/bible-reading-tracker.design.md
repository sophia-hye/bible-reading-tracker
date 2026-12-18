---
template: design
version: 1.26
feature: bible-reading-tracker
date: 2026-06-20
author: jhkim8
project: Bible Reading Tracker
version_project: 0.9.0
---

# Bible Reading Tracker 설계 문서

> **요약**: 오프라인 우선(offline-first) React Native(Expo) 앱으로, 로컬 SQLite를 단일 진실원본(source of truth)으로 사용하고 Supabase(Postgres + Auth + Realtime + RLS)와 멱등 업서트 기반으로 동기화하는 성경 통독 트래커.
>
> **Project**: Bible Reading Tracker
> **Version**: 0.9.0
> **Author**: jhkim8
> **Date**: 2026-06-20
> **Status**: Reviewed (doc v0.2 — design-validator 검토 반영)
> **Planning Doc**: [bible-reading-tracker.plan.md](../../01-plan/features/bible-reading-tracker.plan.md)
> **Figma**: DoLF — "Tracker" 페이지 App 프레임 (390×844, 00 Start ~ Group dashboard 등 26개)

### Pipeline References

| Phase | Document | Status |
|-------|----------|--------|
| Phase 1 | Schema Definition (본 문서 §3) | ✅ (본 문서에 통합) |
| Phase 2 | Coding Conventions (본 문서 §10) | ✅ (본 문서에 통합) |
| Phase 3 | Mockup (Figma "Tracker" App 프레임) | ✅ 외부(Figma) |
| Phase 4 | API Spec (본 문서 §4 — Supabase 자동 REST + RPC) | ✅ (본 문서에 통합) |

---

## 1. 개요 (Overview)

### 1.1 설계 목표 (Design Goals)

1. **오프라인 우선**: 네트워크 없이 체크/조회/통계/추천이 100% 동작 (비기능 요구사항 충족). SQLite가 로컬 진실원본.
2. **결정론적 시각화**: 1,189장·31,094절 메타데이터로 점 매트릭스를 항상 동일하게 렌더. **장 매트릭스 점 크기 = 장 길이(장별 절 수, `verse-counts.verses[]`에서 파생)**, **절 그리드 점 크기 = 절 글자수 단계(`verse-length-steps`)** — 두 데이터의 단위가 다름에 유의(§3.2).
3. **멱등 동기화**: `reading_log`를 `(user, book, chapter)` 단위 멱등 업서트로 멀티 기기 충돌을 last-write-wins로 해소.
4. **순수 도메인 로직 분리**: 진행률·streak·분량 추천을 외부 의존 없는 순수 함수로 → 단위 테스트 80%+ 용이.
5. **Phase 2 전방 호환**: MVP 스키마/RLS를 소셜(그룹·리더보드) 확장에도 깨지지 않도록 설계.

> **설계 범위 (Plan v2.0 반영)**: 본 문서는 **MVP = 통독 트래커 엔진**의 설계다. Plan이 v2.0에서 **커뮤니티-first 교회 SNS**(피드·게시물 4종·팔로우·모더레이션, Plan §4.5 / FR-29~41 — 팔로우는 Plan 2.55에서 철회)로 확장되었으나, 커뮤니티는 **Phase 2(비공개 베타)의 독립 설계 문서**(`*-community.design.md`)로 별도 작성한다. 단, MVP 데이터/인증/RLS·Storage 기반은 커뮤니티 확장과 충돌하지 않도록 전방 호환으로 둔다(§3.1·§7). 본 문서의 트래커 설계는 그대로 유효.

### 1.2 설계 원칙 (Design Principles)

- **Single source of truth (local)**: UI는 SQLite만 읽고, 동기화 레이어가 Supabase와 양방향 조정.
- **Domain purity**: `src/domain/`은 React/Expo/Supabase를 import하지 않음 (순수 TS).
- **Service abstraction**: Supabase 직접 호출은 `src/services/`·`src/lib/`에만. 도메인/화면은 BaaS를 모름 → 백엔드 교체 가능(위험 대응 "BaaS 종속성").
- **Static data is bundled**: 성경 66권 메타·절 수·길이 단계는 앱 번들 정적 자산(`src/data/`), 서버 왕복 없음.
- **Immutable updates**: 상태는 항상 새 객체 생성 (no mutation).

---

## 2. 아키텍처 (Architecture)

### 2.1 컴포넌트 다이어그램

```
┌──────────────────────────────────────────────────────────┐
│                  React Native (Expo) App                  │
│                                                            │
│  Presentation (app/ 화면 · components/ · hooks/)          │
│        │ reads/writes                                      │
│        ▼                                                   │
│  Application (stores/ Zustand · services/)                 │
│        │                  │                                │
│        ▼                  ▼                                │
│  Domain (domain/        Infrastructure                     │
│  progress·streak·       (db/ SQLite · lib/supabase ·       │
│  recommend 순수)         lib/sync · notifications)         │
│                              │ offline-first               │
└──────────────────────────────┼─────────────────────────────┘
                               │ HTTPS (online only)
                               ▼
              ┌────────────────────────────────┐
              │           Supabase             │
              │  Auth · Postgres(RLS) · Realtime│
              └────────────────────────────────┘
```

### 2.2 데이터 흐름 (오프라인 우선)

```
[체크 탭] → Zustand action → SQLite UPSERT(reading_log, dirty=1)
          → 도메인 재계산(progress/streak) → UI 즉시 갱신 (<200ms)
          → (온라인 시) SyncQueue → Supabase upsert → dirty=0
          → Realtime/pull → 다른 기기 변경 머지(last-write-wins)
```

### 2.3 동기화 전략 (Sync)

| 항목 | 규칙 |
|------|------|
| 진실원본 | 로컬 SQLite (UI는 항상 로컬만 읽음) |
| 쓰기 | 로컬 즉시 반영 + `dirty` 플래그, 백그라운드 push |
| 충돌 해결 | 서버 `updated_at` 기준 **last-write-wins**. `reading_log`는 `(user_id, cycle, book_order, chapter)` 유니크 → **멱등 업서트** |
| **타이브레이커** | `updated_at` 동률 시 **`read=true` 우선**(읽음 보존이 사용자 의도에 안전). `read`는 불리언이라 이 한 단계로 두 기기가 **결정론적으로 수렴**(값이 둘뿐) → `reading_log`엔 추가 기준 불필요. id 사전순 3차 기준은 비불리언 필드 도입 시에만 적용 (D-1 확정) |
| 삭제(체크 해제) | soft-delete: `read=false`, **`read_at=null`**, `updated_at=now()`. 물리 삭제 안 함 → 동기화 일관성 |
| **dirty 보호** | pull 머지 시 **로컬 `dirty=1` 행은 서버 push로 덮지 않음** — 로컬 미전송 변경을 우선 flush 후, 서버가 더 최신이면 그때 머지(로컬 변경 유실 방지) |
| 풀(pull) | 로그인 직후 + Realtime 구독(`reading_log`, Phase 2: `group_member`). `WHERE updated_at > last_synced_at` |
| 큐 | **멱등 엔티티(reading_log 등)는 행별 `dirty` 플래그 기반 push가 1차 메커니즘**(중복 적재 없이 단순·견고). `sync_queue`는 **비멱등 작업(예: 미디어 업로드, 순서 의존 작업)용으로 예약** (D-2 확정) |

### 2.4 의존성

| 컴포넌트 | 의존 | 목적 |
|----------|------|------|
| Presentation | Application, Domain | 화면 렌더·이벤트 |
| stores (Zustand) | services, domain | 상태 보관·액션 |
| services | db, lib(supabase/sync), domain | 유스케이스 오케스트레이션 |
| domain | (없음 — 순수) | 진행률·streak·추천 계산 |
| db (SQLite) | domain types | 로컬 영속화 |
| lib/sync | db, lib/supabase | 양방향 동기화 |

---

## 3. 데이터 모델 (Data Model)

> Postgres(Supabase)와 로컬 SQLite는 **동일 논리 스키마**를 공유. 정적 성경 데이터는 양쪽 모두 번들/시드.

### 3.1 엔티티 관계 (ER)

```
[auth.users] 1─1 [profile]
   │ 1
   ├──N [reading_log]      (book_id, chapter, read, read_at)
   ├──1 [streak]
   ├──N [achievement]
   ├──1 [user_plan] ─N─→ [reading_plan](정적)
   └──(Phase2) N [group_member]─N─[group], N [friendship], N [challenge_member]

[book](정적) 1─N [reading_log]
[bible_version](정적) 1─N [verse](정적/캐시)
```

### 3.2 정적 데이터 (앱 번들, 서버 시드)

이미 확보된 두 JSON을 `src/data/`로 번들. 런타임 네트워크 불필요. **두 파일의 인코딩 단위가 다르므로 혼동 주의**:

| 파일 | 단위 | 의미 | 검증 |
|------|------|------|------|
| `verse-counts.json` | **장(chapter)별** | `verses[]` = 각 장의 절 수 | 66권·1,189장·31,094절, 장 합계 1,189 일치 |
| `verse-length-steps.json` | **절(verse)별** ⚠️ | 각 절의 글자수 3분위 단계(0/1/2) 문자열 | Genesis 문자열 길이=**1533**(=총 절수, 장수 50 아님), Obadiah=21절. 모든 책 문자열 길이 == `totalVerses` |

> ✅ 2026-12-07 해소. 두 데이터셋을 **번들 본문에서 재생성**했다(`scripts/build-bible-text.mjs`).
> - `verse-counts.json`: `"version": "bundled KRV+WEB (min per chapter)"`. 장 완독 기준은 번들 역본 중 **절 수가 적은 쪽**(어느 역본으로 읽어도 장이 완료되도록) → 총 31,094절. 개역한글 자체는 31,103절, WEB은 31,098절(`src/data/bible/MANIFEST.json`).
> - `verse-length-steps.json`: 개역한글 본문 글자수 3분위로 재계산. 경계가 기존 문서값 43/64자와 일치해 기존 데이터셋이 같은 본문에서 파생된 것임이 확인됐다.
> - 역본에 따라 화면에 보이는 절 수가 기준보다 많을 수 있다(예: 누가복음 17장 개역한글 37절 / WEB 36절 / 기준 36절). 두 역본의 장별 절 수가 다른 장은 모두 9개(아가 6, 누가 17, 행 8·15·24, 롬 14·16, 고후 13, 요삼 1)다.
> - 그래서 장 완독 판정은 "같음"이 아니라 `절 읽음 ≥ 기준`이다. 규칙은 `src/domain/chapterCompletion.ts`의 `isChapterComplete()` 한 곳에 두고, 읽기 화면과 절 그리드 화면이 모두 이 함수를 쓴다(두 화면에 복제돼 있던 판정식이 한쪽만 고쳐져 장 읽음이 뒤집히는 사고를 막는다).
> - 판정에 쓰는 읽은 절 수는 화면 상태가 아니라 `countVerseReads()`로 DB를 센다 — 절을 연타해 setState가 밀려도 어긋나지 않는다.
> - WEB은 절 번호에 구멍이 있는 장이 있다(누가 17, 행 8·15·24). 그래서 번들 자료형은 `[절 번호, 본문]` 쌍을 보존하고, 완독 판정도 번호 집합이 아니라 **개수**로 비교한다.

```typescript
// src/types/bible.ts (Domain)
type Testament = 'OT' | 'NT';
type SizeStep = 0 | 1 | 2; // 소/중/대 → 점 반지름 {r0,r1,r2}

interface BibleBook {
  order: number;        // 1..66 — 정규 키(단일 식별자)
  abbr: string;         // "Gen" (verse-counts)
  nameEn: string;       // "Genesis"
  nameKo: string;       // "창세기"
  testament: Testament;
  genre: string;        // 오경/역사서/.../복음서/...
  chapterCount: number; // 50
  totalVerses: number;  // 1533
  verses: number[];     // [장1 절수, 장2 절수, ...] length === chapterCount
}

// 장 매트릭스(DotMatrix)용 — 점 크기는 "장 길이(절 수)"에서 파생
interface ChapterDotMeta {
  bookOrder: number;    // 1..66
  chapter: number;      // 1-based
  verseCount: number;   // = book.verses[chapter-1]
  sizeStep: SizeStep;   // verses[] 분위로 계산(아래)
}

// 절 그리드(VerseGrid, 드릴다운)용 — 점 크기는 "절 글자수 단계"
interface VerseDotMeta {
  bookOrder: number;
  chapter: number;
  verse: number;        // 1-based
  sizeStep: SizeStep;   // verse-length-steps 문자열의 해당 문자
}
```

#### 3.2.1 정적 데이터 어댑터 (키 정규화 + 무결성)

두 JSON은 책 식별자가 다름(`verse-counts`=`abbr`/`name_en`, `verse-length-steps`=전체 영문명 키). **`order`(1..66)를 유일 정규 키로 통일**하고, 빌드/로드 시 어댑터가 결합:

- 결합 규칙: `verse-counts.name_en` → `verse-length-steps` 키, **정확 일치**. (과거 시편이 `name_en="Psalm"`(단수)로 키 `"Psalms"`와 불일치했으나 **데이터를 "Psalms"로 정정** — 정규화 불필요. 불일치 발생 시 무결성 검증에서 차단)
- **점 크기 파생**:
  - 장 매트릭스: `ChapterDotMeta.sizeStep`은 `verses[]`(장별 절 수)에 대해 별도 임계값(예: 전체 1,189장 절수 분포의 3분위)으로 계산 — `verse-length-steps`를 쓰지 않음.
  - 절 그리드: `VerseDotMeta.sizeStep`은 `verse-length-steps[bookKey]`의 누적 오프셋(이전 장들 절수 합)에서 해당 절 문자를 읽어 매핑.
- **무결성 검증 스크립트**(빌드 타임, `tests`/`scripts`): ① 66권 ② 장합 1,189 ③ 각 책 `verses.length === chapterCount` ④ 각 책 `verse-length-steps` 문자열 길이 === `totalVerses` ⑤ 두 JSON 키 1:1 매칭(시편 정규화 포함). 하나라도 실패 시 빌드 실패.

### 3.3 Supabase Postgres 스키마 (MVP)

```sql
-- 프로필 (auth.users 1:1 확장)
create table profile (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  photo_url text,
  locale text default 'ko',
  preferred_version text default 'KRV',   -- KRV | NIV(비활성)
  leaderboard_visibility text default 'private', -- private|group|public
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 장별 읽음 기록 (핵심) — 회차(cycle) 차원 포함, 멱등 업서트 키
create table reading_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null default '',  -- 역본(KRV|WEB). 역본이 다르면 다른 읽음이다(§3.4a)
                                     -- 기본값은 '미정' — 서버는 역본을 추측하지 않는다(§3.4a)
  cycle int not null default 1,   -- 회독 회차(1-based). 회독별 기록 보존
  book_order int not null,        -- 1..66 (정적 book 참조; 정적표는 클라 번들)
  chapter int not null,           -- 1-based
  read boolean not null default true,
  read_at timestamptz,
  source text default 'manual',   -- manual|reader|import
  updated_at timestamptz default now(),
  unique (user_id, version, cycle, book_order, chapter)  -- 역본·회차 포함 멱등 보장
);

-- 회독 진행 상태 (사용자별 현재/완독 회차)
create table reading_cycle (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null default '',  -- 회차도 역본별이다. 기본값은 '미정'(§3.4a)
  current_cycle int not null default 1,
  completed_cycles int not null default 0,
  started_at timestamptz default now(),
  updated_at timestamptz default now(),
  primary key (user_id, version)
);

-- 회독 미션 (목표 회차: 사다리 단계 또는 커스텀)
create table reading_mission (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_cycle int not null,      -- 목표 회차 (1,3,5,7,10... 또는 커스텀)
  type text not null default 'ladder', -- ladder | custom
  status text not null default 'active', -- active | achieved
  achieved_at timestamptz,
  updated_at timestamptz default now(),
  unique (user_id, target_cycle)
);

-- 연속 기록
create table streak (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current int default 0,
  longest int default 0,
  last_read_date date,
  updated_at timestamptz default now()
);

-- 성취/배지
create table achievement (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_key text not null,        -- first_step|week_streak|ot_done|...
  achieved_at timestamptz default now(),
  unique (user_id, badge_key)
);

-- 통독 계획 템플릿 (정적/공용)
create table reading_plan (
  id text primary key,            -- 'year-1' | 'days-90' | 'nt-90' ...
  name text not null,
  total_days int not null,
  order_category text,            -- canonical|nt-first|thematic|chronological|genre
  schedule jsonb not null         -- [{day:1, items:[{bookOrder,chapStart,chapEnd}]}...]
);

-- 사용자가 선택한 계획
create table user_plan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text references reading_plan(id),
  start_date date not null,
  status text default 'active',   -- active|paused|done
  updated_at timestamptz default now(),
  unique (user_id, plan_id, start_date)
);

create index on reading_log (user_id, updated_at);  -- 증분 pull
```

> **reading_plan 시드 (M-1 반영)**: `schedule jsonb` = `[{day, items:[{bookOrder, chapStart, chapEnd}]}]`. MVP는 **성경순(canonical)·1년·90일·신약90일** 4종을 빌드 타임에 `verse-counts`로 생성(균등 분배 알고리즘, `src/data/plans/`에 산출물 번들). 주제별/연대기/장르별 순서(Plan §6.0)는 Phase 2. 생성 스크립트도 §3.2.1 무결성 검증에 포함(장 누락/중복 0).
>
> **verse(본문) 테이블 & MVP 경계 (H-3 반영)**: Plan에서 FR-01a(개역한글 본문 읽기)는 MVP/High이나, 본문 데이터·라이선스(대한성서공회 서면 확인, 부록 A)에 의존. **결정: FR-01a를 "라이선스 확보 블로커"로 명시** — 본문(Reader)은 라이선스+데이터 확보 시 `verse(version_id, book_order, chapter, verse, text)` 시드로 활성화하고, 확보 전 MVP에서는 **장/절 체크·진행 추적은 본문 없이 완전 동작**(체크 트래킹이 MVP의 진짜 핵심). 확보가 지연되면 Reader는 Phase 2로 강등(Plan과 합의 필요). 절 단위 체크는 `reading_log`에 `verse int null` 컬럼 추가로 확장(드릴다운).
>
> **번역본별 절 수 (H-4 반영)**: 현재 정적 데이터는 **단일(KRV 근사) 절 수 1종**뿐. **MVP는 이 단일 데이터셋만 사용**. 온보딩의 번역본 선택(KRV/NIV)에 따른 **번역본별 절 수 분기는 Phase 2**로 분리(`verse.version_id`별 데이터셋 확보 후). `profile.preferred_version`은 MVP에서 표기/설정값으로만 보관.

### 3.5 회독(Multiple Read-Throughs) 도메인 규칙 (Plan §4.4)

> **결정**: 회차별 순차 트래킹 + 미션 사다리(고정+커스텀) + 누적 농도/링 시각화.

```typescript
// src/domain/cycle.ts (순수 함수)
// 한 회차 완독 여부: 해당 cycle의 read=true 장이 1,189개
function isCycleComplete(readChaptersInCycle: number): boolean // === TOTAL_CHAPTERS(1189)

// 장별 누적 회독 깊이: 해당 (book,chapter)를 read한 cycle 수
type DepthByChapter = Map<string, number>; // key=`${bookOrder}:${chapter}` → depth(0..currentCycle)

// 시각화 농도 단계: depth → 무채색 농담 step (예: 0=연회색, 1..N 점진적 잉크 농도/링 가산)
function depthToInkStep(depth: number, maxCycleSeen: number): number
```

| 규칙 | 내용 |
|------|------|
| 현재 회차 | `reading_cycle.current_cycle`. 현재 회차의 1,189장 완성 시 `completed_cycles++`, `current_cycle++` (도메인이 계산, services가 영속화) |
| 완독 회차 수 | `completed_cycles` = 1,189장을 모두 채운 회차의 수 |
| 미션 사다리 | 기본 `[1,3,5,7,10,...]` 상수. 현재 미션 = `completed_cycles` 초과 첫 목표. 달성 시 `reading_mission.status='achieved'` + 다음 단계 active 생성 |
| 커스텀 목표 | `reading_mission.type='custom'`, 사다리와 병존 가능(둘 중 가까운 목표를 "다음 목표"로 표시) |
| 시각화 | DotMatrix는 `read` 이진이 아니라 **누적 깊이(depth)**로 농도/링 렌더. "현재 회차만 보기"는 `cycle===current_cycle` 필터, "전체 누적 보기"는 depth (추후 토글) |
| 회독 완료 연출 | 회차 완성 시 Completed/Badge unlocked 모달 + 회독 배지(3·7·10독 등, Plan §5.1) |
| 동기화 | `reading_log` 멱등키에 `cycle` 포함. `reading_cycle`/`reading_mission`도 last-write-wins 업서트 |

### 3.4 로컬 SQLite 스키마 (오프라인)

Postgres와 동일 컬럼 + 동기화 메타 컬럼 추가:

```sql
CREATE TABLE reading_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'KRV',  -- 역본 (KRV|WEB) — §3.4a
  cycle INTEGER NOT NULL DEFAULT 1,     -- 회독 회차
  book_order INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 1,
  read_at TEXT,
  source TEXT DEFAULT 'manual',
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,     -- 1=미동기화
  UNIQUE (user_id, version, cycle, book_order, chapter)
);
CREATE TABLE reading_cycle (
  user_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'KRV',
  current_cycle INTEGER NOT NULL DEFAULT 1,
  completed_cycles INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, dirty INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, version)
);
CREATE TABLE sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL, op TEXT NOT NULL, payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE sync_meta (entity TEXT PRIMARY KEY, last_synced_at TEXT);
-- reading_mission / streak / achievement / user_plan 동일 패턴(+dirty)
```

**스키마 버전**: `PRAGMA user_version`에 적는다(`SCHEMA_VERSION`, 현재 2). `initSchema`가 설치본의 버전을 보고 필요한 단계만 올린 뒤 `CREATE TABLE IF NOT EXISTS`로 빈 테이블을 채운다 — 새 설치와 업그레이드가 같은 한 경로를 지난다.

---

### 3.4a 역본별 읽음 기록 (Plan FR-01c)

**개역한글로 읽은 장은 WEB에서는 아직 안 읽은 장이다.** 그래서 역본(`version`)이 읽음 기록의 한 차원이고 자연 키의 일부다: `reading_log`=(user, version, cycle, book, chapter), `verse_log`=(+verse), `reading_cycle`=(user, version).

| 무엇 | 역본별인가 | 이유 |
|------|-----------|------|
| 장·절 읽음 체크, 점 채움 | 역본별 | 같은 장을 두 역본으로 읽으면 두 번 읽은 것이다 |
| 진행률(전체·구약·신약·책별), 오늘 읽을 분량 추천, 목표 진도 | 역본별 | 지금 고른 역본의 기록만 본다 |
| 회차(N독) 번호 | 역본별 | 개역한글을 완독해 2회차로 올라가도 WEB은 1회차에 머문다 |
| 연속 기록(streak)·읽은 날짜 | 합산 | 무엇으로 읽었든 그날 성경을 읽은 것이다 |
| 누적 완독 횟수(미션 사다리·배지의 N독) | 합산 | 개역한글 1독 + WEB 1독 = 2독. 역본을 바꿨다고 지난 N독이 사라지면 안 된다 |
| 누적 깊이(점 농도) | 합산 | `mergeDepthMaps`가 역본별 깊이를 더한다 — 그 장을 지나간 횟수 |

**타입**: `BibleVersion = 'KRV' | 'WEB'` (`src/types/bible.ts`). 번들 역본 타입(`BundledTranslation`)이 이 유니온을 그대로 쓴다. DB는 TEXT이므로 유료 역본(FR-50)이 붙을 때는 유니온만 넓히면 되고 스키마 변경이 없다. 유니온이라 `(userId, version)` 두 문자열 인자를 뒤바꿔 넘기면 컴파일이 막는다.

**조회에 역본이 빠질 수 없게**: 장을 가리키는 좌표를 `ChapterRef`(user·version·cycle·book·chapter)·`CycleRef` 객체로 받는다. 인자를 하나 더 늘리는 방식이면 호출부에서 조용히 빠뜨릴 수 있고, 그 결과는 "두 역본의 기록이 섞인 진도"라 화면만 보고는 알아채기 어렵다.

**1.0.x 마이그레이션(역본 없던 기록)**: SQLite는 UNIQUE 제약을 뒤에 바꿀 수 없으므로 세 테이블을 새로 만들어 옮겨 담는다(`migrateToV2`). 옮길 때 역본은 아직 알 수 없으므로 빈 문자열(미정)로 두고 `dirty`는 그대로 보존한다(이미 서버와 맞춘 행을 다시 올리지 않는다). 그다음 앱이 설정을 읽을 수 있는 시점(`readingStore.init`)에 `claimLegacyVersion(version)`이 그 기록을 **지금 선택된 역본** 것으로 확정한다 — 사용자가 그때 보고 있던 역본으로 읽은 것이므로, 업데이트 직후에도 화면의 진도가 그대로 보인다. 확정한 행은 자연 키(id)가 바뀌었으므로 `dirty=1`로 세워 서버에도 역본을 알린다.

**서버 측(`0002` 마이그레이션)**: 서버도 옛 행의 역본을 모른다 — 어느 역본을 보고 있었는지는 기기의 설정에만 있다. 그래서 로컬과 **같은 미정 표시(빈 문자열)** 를 쓴다: 열을 nullable로 더하고 → 비어 있는 행을 `''`로 채우고 → 기본값·NOT NULL을 건다(여러 번 실행해도 결과가 같다). 서버가 임의로 `KRV`라고 적으면 WEB을 읽던 계정의 기록이 개역한글 진도로 둔갑하므로 절대 추측하지 않는다. `''` 행은 **클라이언트가 pull할 때 건너뛴다**(`fromRow`가 아는 역본이 아닌 행을 버린다) — 그 기록은 기기가 `claimLegacyVersion`으로 확정해 올려 보낸 제 역본 행으로 돌아온다. 같은 규칙이 미래 버전 앱이 올린 모르는 역본(FR-50 유료 역본)도 막아 준다: 그 역본을 아는 앱 버전이 제대로 내려받는다. 서버에 남는 `''` 행은 어떤 조회에도 걸리지 않는 흔적이며, 다른 기기가 아직 업그레이드하지 않았을 수 있으므로 지우지 않는다.

**진행률 RPC**: `brt_progress_summary(p_user, p_version)`은 `brt_reading_cycle`을 **left join + `coalesce(current_cycle, 1)`** 으로 본다. 처음 펴 본 역본은 회차 행이 아직 없는데, inner join이면 그동안 읽은 장이 모두 0으로 보인다.

**동기화**: dirty 행 push는 200행씩 나눠 보내고 묶음마다 완료 표시를 한다(`pushDirty`). 통독 한 회차가 1,189장이라 첫 로그인·오프라인 복귀 때 밀린 행을 통째로 한 요청에 담으면 타임아웃·용량 제한에 걸려 매번 같은 자리에서 실패하고, push가 끝나지 않으니 pull도 영원히 못 간다. 완료 표시는 **보낸 판(`updated_at`)이 그대로인 행만** 지운다(`markReadingLogsSynced`) — 요청을 기다리는 동안 사용자가 그 장을 다시 체크·해제하면 같은 자연 키에 더 새 판이 덮여 있는데, id만 보고 지우면 그 변경이 영원히 안 올라간다(로컬은 안읽음, 서버는 읽음으로 갈라진다).

**pull 커서**: `sync_meta`의 키에 **아는 역본 목록을 넣는다**(`reading_log:KRV,WEB`). pull은 모르는 역본 행을 버리면서도 커서를 그 행 뒤로 밀어야 한다 — 안 그러면 그 행이 묶음 맨 끝에 있을 때 커서가 멈춰 같은 이력을 매번 다시 내려받는다. 그래서 어댑터가 `{rows, maxUpdatedAt}`을 돌려주고 `maxUpdatedAt`은 **버린 행까지 센** 값이다. 건너뛴 행을 잃지 않는 장치가 키다: 역본이 늘면 키가 바뀌어 커서 없는 상태가 되고 그 한 번은 처음부터 다시 받는다(머지가 멱등이라 안전하다).

**합산 값이 끊기지 않게**: **배지는 "지금까지 지나간 모든 장"으로 센다** — `depth`의 키(역본·회차를 모두 가로지른 읽은 장)가 그 집합이다. 역본만 합치면 모자란다: 완독하면 그 역본이 다음 회차로 올라가 현재 회차가 비므로, 완독하는 **그 순간** 창세기 완독·구약 완독 배지가 통째로 사라지고 다음 회독에서 같은 배지 모달이 다시 뜬다(배지는 로컬에도 서버에도 저장하지 않고 매번 계산한다). 완독 축하(`justCompleted`)는 합산 완독 횟수끼리 비교한다: 역본별 수와 합계를 섞으면 두 역본을 읽는 사용자에게는 영원히 뜨지 않는다. 미션 사다리의 자동 목표도 합산 기준(`defaultMissionTarget(completed + 1)`)이라 홈·미션·통계 세 화면이 같은 값을 보인다 — 자동 추천은 진행 중인 회독의 **다음** 칸이고(2독 완료 → 5독), 선택지(`v > completed`)에는 진행 중인 3독도 남는다.

**UI**: 트래커 화면 상단에 어느 역본의 진도인지 한 줄로 밝힌다(`tracker.versionNote`). 통계 화면의 진행률 기준 줄도 역본을 함께 적는다(`stats.basis`). 역본을 바꾸면 점이 통째로 달라지므로, 표시가 없으면 "진도가 사라졌다"로 읽힌다. 역본 전환은 본문 화면의 토글 한 곳에서만 하고(`settings.translation`), 스토어가 그 값을 보고 파생 상태를 다시 읽는다 — 본문과 점이 다른 역본을 가리키는 상태가 생기지 않게 화면에 지역 상태를 두지 않는다.

---

### 3.6 통독 목표(goal) 도메인 규칙 (Plan FR-04/FR-24)

목표는 **무엇을(범위) 얼마 동안(기간)** 읽을 것인가이며, 회독(N독) 축과는 별개다. 회독은 "몇 번 읽었나", 목표는 "이번에 어디까지를 며칠 안에"를 가리킨다.

| 개념 | 값 | 비고 |
|------|-----|------|
| `kind` | `whole` \| `preset` \| `books` | 범위의 종류 |
| `preset` | `ot` \| `nt` \| `psalms-proverbs` \| `pentateuch` \| `gospels` | `kind === 'preset'`일 때만 |
| `books` | 책 order 배열 | `kind === 'books'`일 때만. 비면 성경 전체로 되돌아간다 |
| `days` | 일 수 | 30/60/90/180/365 중 선택 |
| `startedOn` | `YYYY-MM-DD` | 목표를 세운 날. 비어 있으면 기한이 날마다 밀리므로 최초 실행 시 못박는다 |

진도 계산(`goalProgress`, 순수 함수):

- `elapsedDays = max(1, 시작일~오늘 + 1)` — 세운 날이 1일째다.
- `daysLeft = max(0, days - elapsedDays + 1)`
- `chaptersPerDay = 남은 장이 0이면 0, 남은 기간이 있으면 ceil(남은 장 / daysLeft), 기간이 끝났으면 남은 장 전부`
- `expectedByToday = min(총 장, round(총 장 x elapsedDays / days))`, `behind = expectedByToday - 읽은 장` (부호 있음 — 음수는 앞서가는 중)
- `overdue = 미완 && daysLeft === 0`

**0.9.x 마이그레이션**: 0.9.x의 `planId`/`customStartOrder`/`customEndOrder`/`customDays`는 **저장만 되고 읽히지 않던 죽은 설정**이었다. `legacyPlanToGoal`로 목표로 옮긴다(`year-1`→완독 365, `days-90`→완독 90, `nt-90`→신약 90, `psalms-30`→시편·잠언 30, `custom`→고른 범위를 책 목록으로 펼침). 기본값은 완독 365일 + 절 단위 체크로, 기존 사용자의 체감 동작을 바꾸지 않는다.

**홈 화면 반영**: 원형 게이지·오늘의 읽기 추천이 모두 목표 범위 기준이다. 추천은 범위를 읽기 순서(§3.6a)대로 지나며 첫 미독 장을 찾는다(`recommendNext(readingSequence(BIBLE_BOOKS, goalBooks(goal), order), isRead, chaptersPerDay)`). 목표가 성경 완독 + 성경순이면 0.9.x와 수치가 같다.

---

### 3.6a 통독 읽기 순서(order) 도메인 규칙 (Plan FR-04a)

목표가 **범위**를 정하면, 읽기 순서는 그 범위를 **어떤 차례로** 지날지 정한다. 범위도 기간도 바꾸지 않으므로 총 분량·하루 분량·기한은 순서와 무관하다.

| 값 | 차례 |
|-----|------|
| `canonical` | 창세기 → 요한계시록 (정경 순서) |
| `nt-first` | 신약 27권을 먼저, 그다음 구약 39권. 각 진영 안에서는 정경 순서 |
| `genre` | 같은 장르끼리 모아서: 오경 → 역사서 → 시가서 → 대선지서 → 소선지서 → 복음서 → 바울서신 → 일반서신 → 예언서. 사도행전이 역사서와 함께 오고 요한계시록이 끝에 오는 두 자리가 정경 순서와 다르다. 장르 안에서는 정경 순서 |
| `custom` | 사용자가 짠 차례(`settings.customOrder`, 책 order 배열). 거기 없는 권은 뒤에 정경 순서로 붙어 한 권도 빠지지 않는다. 지정이 비면 정경 순서와 같다 |

순수 함수(`src/domain/readingOrder.ts`):

- `orderBooks(books, order, custom?)` — 받은 책들만 세운다. 입력 배열은 바꾸지 않는다. 장르 차례는 **받은 책들** 안에서 처음 나온 순서이므로, 일부 권만 넘기면 차례가 달라질 수 있다(사도행전만 든 역사서는 복음서 뒤로 간다).
- `readingSequence(allBooks, selected, order, custom?)` — **전체 정경으로 순서를 먼저 세우고 고른 권만 남긴다.** 화면은 이 함수를 쓴다. 장르 차례가 어떤 권을 골랐는지에 따라 흔들리지 않게 하기 위해서다(FR-24로 몇 권만 골라도 "율법 → 역사 → …"라는 약속이 지켜진다).
- `swapBookOrders(orders, a, b)` / `moveBookOrderToFront(orders, bookOrder)` — 차례 안에서 자리 옮기기. 인덱스 계산이 가장 틀리기 쉬운 자리이므로 화면이 아니라 도메인에 두고 경계(맨 앞에서 위로, 목록에 없는 권, 빈 목록)를 테스트로 고정했다.
- `isReadingOrder(value)` — 타입 가드. `lib/settings.ts`의 검역이 이것으로 모르는 값을 `canonical`로 되돌린다. 0.9.x가 검역 없이 저장해 둔 값이 그대로 추천 경로에 들어오기 때문이다.

**0.9.x 마이그레이션**: `settings.order`는 온보딩이 저장만 하고 아무도 읽지 않던 설정이었다(FR-04의 `planId`와 같은 처지). 값의 의미(`canonical`/`nt-first`/`genre`)는 그대로 쓰므로 변환이 필요 없고, 타입만 `string` → `ReadingOrder`로 좁혔다. 기본값은 `canonical`로, 기존 사용자의 추천 결과가 바뀌지 않는다.

**UI**: 목표 설정 화면(`app/goal.tsx`)의 기간 아래와 온보딩 2단계가 `components/ReadingOrderPicker.tsx`를 공유한다. 목표와 순서는 `setGoal(goal, {order, customOrder})` 한 번의 쓰기로 함께 저장한다(둘로 나누면 목표만 저장된 채 "저장 실패"를 알리는 반쪽 상태가 생긴다). 범위·기간이 그대로면 `goalStartedOn`을 유지한다 — 차례만 바꾼 것은 목표를 다시 세운 것이 아니므로 기한이 밀리지 않아야 한다.

**사용자 지정 편집**: `custom`을 고르면 선택기가 고른 범위의 권 목록(`components/BookOrderList.tsx`)을 펼친다. 목록은 홈과 같은 `readingSequence`로 세워 "보이는 차례"와 "읽는 차례"가 어긋나지 않게 한다. 드래그가 아니라 위·아래·맨 위 버튼으로 옮긴다(완독 목표에서 맨 아래 권을 한 칸씩 올리면 65번을 눌러야 한다) — 화면이 이미 세로로 스크롤되므로 세로 드래그를 겹치면 두 제스처가 서로를 빼앗는다(§5.2의 드래그 체크와 같은 이유로 가로 드래그만 격자에 맡겼다). "정경 순서로 되돌리기"는 지정을 비우는 것이고, 비면 정경 순서로 동작한다 — 그 상태에서는 "아직 옮긴 권이 없어 정경 순서와 같아요"를 띄워, 사용자 지정으로 보이는데 순서가 안 먹는 것처럼 느끼지 않게 한다. 고른 권이 0권이면(직접 고르기 직후) 목록을 아예 펼치지 않는다: 그때 `goalBooks`는 전체 66권으로 되돌리므로, 고르지도 않은 권을 배열하게 된다. 한 권을 옮길 때는 **66권 전체 차례**를 저장한다 — 범위를 좁힌 채 옮겨도 예전에 짜 둔 범위 밖 권의 자리가 사라지지 않아야 한다. 범위(FR-04/FR-24)를 나중에 바꿔도 목록이 따라온다: 빠진 권은 `orderBooks`가 뒤에 정경 순서로 붙이고, 범위 밖의 권은 무시한다.


### 3.7 수익화 도메인 규칙 (Plan FR-47·48·49)

광고와 결제를 **순수 도메인 + 포트/어댑터**로 갈라 둔다. 광고 SDK와 스토어 결제는 네이티브 모듈이라 Expo Go·jest에서 불러오는 것 자체가 실패하므로, 판정 규칙을 네이티브에 섞으면 테스트가 불가능해진다.

| 모듈 | Layer | 역할 |
|------|-------|------|
| `src/domain/entitlement.ts` | Domain | 보유 상품 목록 → 지금의 권한(`Entitlement`). 상품 ID 정의 |
| `src/domain/adPolicy.ts` | Domain | 허용·금지 위치, 하루 상한·쿨다운 판정, 광고 요청 전역 설정 |
| `src/domain/subscriptionExpiry.ts` | Domain | 스토어가 만료일을 주지 않을 때 적어 둘 유효 기간(`expiryOf`) |
| `src/services/billing.ts` | Application(포트) | `BillingApi` — connect/products/buy/restore |
| `src/services/keyValue.ts` | Application(포트) | `KeyValueStore` — 작은 값 저장 |
| `src/services/premiumService.ts` | Application | 캐시 우선 판정 + 스토어 재확인, 구매 |
| `src/services/adService.ts` | Application | 빈도 확인과 기록을 한 번에(`claimInterstitial`) |
| `lib/billing/storeBilling.ts` | Infrastructure | `react-native-iap` 어댑터 |
| `lib/ads/ads.ts`·`adUnits.ts` | Infrastructure | AdMob 초기화·전면광고 노출, 광고 단위 ID |
| `lib/store/premiumStore.ts` | Presentation(상태) | 화면들이 같은 판정을 보게 하는 Zustand 스토어 |

**권한 판정 규칙** (`entitlementOf`)
- 평생 상품(`premium.lifetime`)이 있으면 그것이 이긴다 — 만료가 없다.
- 없으면 아직 만료되지 않은 구독 중 **가장 멀리 가는 것**. 만료 시각을 읽을 수 없는 구독은 살아 있다고 볼 근거가 없어 무효로 둔다.
- 모르는 상품 ID는 무시한다 — 유료 역본 단품(`version.*`)이 섞여 들어와도 프리미엄이 되지 않는다(§9.1의 분리 원칙).
- 시계를 읽을 수 없으면 만료 판정을 **건너뛴다**. 결제한 사용자를 기기 시계 문제로 잠그지 않는 쪽을 택한다.
- 기기 안에서만 판정하므로 시계를 되돌리면 만료를 늦출 수 있다. 프리미엄은 원가가 0인 편의 기능이라 이 위험을 받아들이지만, **저작권 사용료를 정산해야 하는 유료 역본(FR-50·52)은 서버 측 영수증 검증이 필수**다.

**오프라인 우선**: 앱 시작에 캐시(`brt_purchases`)로 즉시 판정하고(`cachedEntitlement`), 이어서 스토어에 다시 물어 환불·해지·갱신을 반영한다(`refreshEntitlement`). 스토어에 닿지 못하면 캐시를 그대로 쓴다 — 비행기 모드에서 통독을 체크하는 사용자가 프리미엄을 잃지 않아야 한다. 구글 플레이 클라이언트 API에는 구독 만료 시각이 없고 `isActive`만 있으므로, 안드로이드에서는 확인 시점부터 **30일**(월 구독 한 주기)을 유효 기간으로 적어 두고 네트워크에 닿을 때마다 늘린다(`expiryOf`·`ACTIVE_GRACE_MS`). 짧게 두면 몇 주 오프라인인 사용자가 잠기고, 길게 두면 해지 후에도 남는다 — 해지는 네트워크에 닿는 순간 반영되므로 긴 쪽을 택했다. 만료를 적을 근거가 아예 없으면(시계도 못 읽음) 그 구독은 **보유 목록에 넣지 않는다**: `expiresAt: null`로 넣으면 영구 구독이 되어 버린다.

**빈 응답을 믿지 않는다**(3일 유예): 스토어가 "보유 상품 없음"을 성공으로 돌려주는 경우는 두 가지가 겹친다 — 정말 환불·해지된 것과, 스토어 계정이 일시적으로 로그아웃·오류 상태인 것. 구분할 방법이 없으므로 캐시가 비어 있지 않은데 빈 응답이 오면 캐시를 유지하고 그 시각만 적어 두며(`emptySince`), 빈 응답이 **3일** 이어진 뒤에 비로소 무료로 내린다. 그 사이에 구매가 다시 보이면 `emptySince`를 지운다.

**구매 직후에는 방금 받은 구매를 1차 진실로 삼는다**: 안드로이드는 승인 직후 보유 목록 조회가 그 구매를 아직 비추지 않는 창이 있어, 재조회만 믿으면 결제한 사용자가 그대로 무료로 떨어진다. 그래서 구매 결과와 조회 결과를 상품 ID별로 **합치고**(만료가 더 먼 쪽이 이김), 재조회가 실패해도 구매는 남는다. 느린 조회가 뒤늦게 끝나 더 새로운 판정을 덮어쓰는 것은 스토어의 세대 카운터로 막는다(`premiumStore`).

**광고 빈도**: 하루 상한 2회 + 쿨다운 30분. 쿨다운은 절대 시간이라 자정을 넘어도 이어진다 — 날이 바뀌었다고 5분 전에 본 광고를 또 띄우지 않는다. 확인과 기록을 `claimInterstitial` 하나로 묶은 이유는 화면 두 곳(완독·배지)에서 동시에 물었을 때 둘 다 띄워 상한을 넘기지 않게 하는 것이다. 횟수를 저장하지 못하면 **띄우지 않는다**(세지 못한 광고는 상한을 무력화하고, 과다 노출은 광고 송출 중지로 이어진다).

**유료 전환된 기능** (Plan §9.1)
| 기능 | 무료로 남는 것 | 막는 지점 |
|------|---------------|-----------|
| 절 단위 체크(FR-42) | 장 단위 체크·드래그·범위 선택 전부 | 트래커 단위 전환, 더보기 단위 전환, 절 그리드 화면 |
| 맞춤 통독 계획(FR-24) | 성경 완독·추천 계획(preset)·읽기 순서 전부 | 목표 설정 화면의 "직접 고르기" |

절 단위는 `settings.checkUnit`을 **덮어쓰지 않고** 판정만 덮는다(`byChapter = checkUnit === 'chapter' || !canVerseUnit`). 0.9.x의 기본값이 `verse`였으므로 기존 사용자 대부분이 해당되는데, 저장된 값을 바꿔 버리면 구독한 뒤에도 예전에 고른 단위가 돌아오지 않는다. 이미 체크해 둔 절 기록은 그대로 남는다.

**광고 안전**(FR-48): 콘텐츠 등급 `G` + 연령 처리 태그 `child`(폐기된 TFCD/TFUA 두 플래그가 `ageRestrictedTreatment` 하나로 합쳐졌다). 금지 위치(`reader`/`qt`/`prayer`/`feed`)와 앱 로드·종료(`appOpen`/`appExit`)는 `AdPlacement` 타입에 **이름으로 올려 두고** `isAdAllowed`가 거부한다 — 나중에 화면이 늘어도 금지 위치에 광고를 두는 코드가 타입만으로는 통과하지 못하게 하는 장치다.

`AD_REQUEST_CONFIG`에는 SDK가 실제로 전달하는 키만 둔다. `react-native-google-mobile-ads`의 `validateAdRequestConfiguration`은 `maxAdContentRating`·`ageRestrictedTreatment`·폐기된 두 플래그·`testDeviceIdentifiers` 외의 키를 **조용히 버리므로**, 적어 두면 지켜진다고 오해하게 된다(그래서 `publisherPrivacyPersonalizationState`를 뺐다). 개인화 광고를 끄는 일은 `child` 처리가 대신한다.

**ATT(앱 추적 투명성) 요청을 하지 않는다.** 아동 대상 처리를 켜면 추적 식별자를 쓰지 않으므로 요청할 이유가 없고, 띄워 놓고 쓰지 않으면 심사에서 되레 문제가 된다. `expo-tracking-transparency`와 `userTrackingUsageDescription`을 모두 뺐다.

**운영 빌드에 광고 단위 ID가 없으면 광고를 아예 띄우지 않는다**(`adUnitId`가 `null`). 구글 테스트 ID로 떨어뜨리면 수익은 0인데 정책 위반(테스트 광고 송출)만 남는다. 테스트 ID는 `__DEV__`에서만 쓰고, 페이월에 그 사실을 적는다.

**구매 지점 고지**(Apple 3.1.2): 페이월에 기간·기간당 가격·자동 갱신과 해지 방법·구독 관리 링크·약관·개인정보처리방침 링크를 함께 둔다. 구매 복원 버튼은 3.1.1 요건이라 권한 상태와 무관하게 항상 보인다.

### 3.7a 첫 실행 진입 경로·전화번호 계정·유료 역본 배선 (Plan FR-54·FR-50)

**첫 화면(온보딩 0단계)**

| 결정 | 내용 | 왜 |
|------|------|-----|
| 애니메이션 | 글자 **열 개**가 한둘씩 차례로 떨어지고, 나머지 290개는 제자리에서 번져 나온다. 3.2초 | 끝난 모습이 **예전의 정적 아트와 픽셀 단위로 같다** — 달라지면 애니메이션이 끝나는 순간 화면이 흔들린다 |
| 왜 열 개만 | 300개를 하나씩 떨어뜨리면 30초가 넘고, y 위치로 시차를 주면 같은 높이의 글자들이 한 몸처럼 움직여 **뭉텅이**로 나타난다 | "한두 개씩"은 간격이 낙하 시간의 **절반보다 커야** 지켜진다(`GAP_MS > FALL_MS / 2`). 그 조건을 `src/domain/fallingArt.ts`에 두고 테스트가 동시 비행 수 ≤ 2를 단정한다 |
| 나머지 글자 | 깊이에 따라 **세 겹**으로 묶어 위에서 아래로 조금씩 늦게 나타난다(겹마다 보간 노드 하나, 숨결만큼 6px 내려앉음) | 290개에 투명도 노드를 달면 저가 기기에서 첫 화면이 끊긴다. 투명도가 0에서 느리게 오르는 동안은 겹의 경계가 보이지 않는다 |
| 구현 | `Animated.Value` **한 개**(0→1 시계) + 글자별 보간 구간, `useNativeDriver` | 300개에 각자 값을 주면 start/stop이 300쌍이 되고, 화면을 떠날 때 새는 타이머가 생긴다. JS 스레드 계산은 첫 화면부터 끊긴다 |
| 투명도 | 떨어지는 열 개만 글자별로, 나머지는 겹 단위로 | 노드가 300개에서 13개로 줄고, 떨어지는 글자가 하늘에서 불쑥 나타나지 않는다 |
| 제목 | 아트와 **같은 시각에** 1.4초 동안 번져 나온다 | 제목이 먼저 또렷하면 떨어지는 글자가 장면의 중심에서 밀려난다. 동작 줄이기 판정은 `lib/useReduceMotion.ts` 한 곳에서 묻는다 |
| 동작 줄이기 | `AccessibilityInfo.isReduceMotionEnabled()`면 완성 프레임으로 건너뛴다 | 멈춘 그림이 이 화면의 본래 모습이라 잃는 것이 없다 |
| 버튼 | 애니메이션이 끝난 뒤 **자리를 비워 둔 채 투명도만** 올려 나타난다 | 나중에 끼워 넣으면 아트 높이가 줄어들어 화면이 한 번 덜컥인다 |

두 갈래는 **무료 시작**(`/auth?intent=start`)과 **로그인**(`/auth`)이다. `intent`는 `shouldCreateUser`로 내려간다 — 그냥 로그인일 때 없는 번호로 계정을 만들면, 번호를 하나 잘못 누른 사용자가 빈 계정에 들어가 제 기록이 사라진 것으로 본다. 키가 없는 빌드(`isSupabaseConfigured === false`)에서는 무료 시작이 계정 화면을 거치지 않고 바로 다음 단계로 간다.

**전화번호 계정 (SMS OTP)**

| 결정 | 내용 | 왜 |
|------|------|-----|
| 기본 경로 | `signInWithOtp({ phone })` → `verifyOtp({ type: 'sms' })` | 가입 단계가 하나다. 비밀번호를 만들지도, 메일함을 열지도 않는다 |
| 임의 이메일 | **넣지 않는다** | Supabase 전화 계정에는 이메일이 없다. 가짜 주소는 계정 복구와 App Store 5.1.1(v) 양쪽에서 짐이 된다 |
| 번호 정규화 | `src/domain/phone.ts`의 `normalizePhone` — E.164로 고정, `+82 010…`의 0을 떨어뜨린다 | 서버가 돌려주는 `user.phone`에는 `+`가 없다. 같은 번호가 두 모양으로 저장되면 같은 사람이 두 계정이 된다 |
| 확인 대상 | 입력창이 아니라 **인증번호를 실제로 보낸 번호**(`sentTo`) | 코드를 기다리는 동안 입력창을 고치는 사용자가 있다 |
| 이메일·비밀번호 | 예전 계정용으로 남긴다 | 이미 만든 사용자를 잠그지 않는다 |
| 세션 채택 | `adoptSession` 한 곳에서 — 게스트 이관(§3.8a) → 이메일·전화 다시 읽기 → 동기화 | 로그인·가입·인증번호 확인 세 길이 같은 일을 하므로, 갈라 두면 한 길만 고쳐지는 일이 생긴다 |

**유료 역본 (FR-50, 판매 잠금)**

| 결정 | 내용 | 왜 |
|------|------|-----|
| 카탈로그 | `src/domain/versionCatalog.ts` — 역본마다 `productId`, 성명표시 문구, `blocked`(`'copyright'`·`'text'`·`null`) | 무엇이 왜 막혀 있는지가 코드 안에 남아야 한다. 주석은 지워지고 상수는 테스트가 지킨다 |
| 판매 여부 | `sellableVersions()`가 빈 목록인 동안 **스토어 창이 열리지 않는다**. `buyVersion`은 `blocked !== null`이면 결제 전에 거절 | 받을 수 없는 본문에 받은 돈은 환불과 심사 거부로 돌아온다 |
| 보유 판정 | 프리미엄과 **같은 캐시**(`brt_purchases`), 판정만 `ownedVersionIds` | 보유 목록은 스토어가 주는 한 벌이다. 둘로 나누면 복원 한 번에 한쪽만 되살아난다 |
| 서버 검증 | 판매를 열기 전에 **서버 측 영수증 검증**이 전제다(§9.1·FR-52) | 역본은 저작권 사용료가 걸려 있어 기기 판정만으로는 모자라다 |
| 구매 자리 | 마이페이지 한 곳. 읽기 화면의 역본 줄은 자리만 잡고 마이페이지로 보낸다 | 성명표시와 복원 버튼을 함께 보여 줘야 하고(심사 3.1.1), 본문을 읽는 중에 결제 창을 띄우면 읽던 자리를 잃는다 |

**마이페이지** — 계정(전화번호/이메일/게스트), 구독 상태와 해지 링크, 구매 복원, 유료 역본을 한 화면에 모은다. 구독과 역본은 계정이 아니라 **스토어**에 붙으므로 게스트도 여기서 결제할 수 있고, 로그아웃해도 결제가 사라지지 않는다.

### 3.7b 한 계정 = 휴대폰 1대 + 태블릿 1대 (Plan FR-56)

목적은 **계정 돌려쓰기 방지**다. 여러 사람이 한 계정을 나눠 쓰면 통독 기록이 누구의 것도 아니게 된다.

**자리는 종류별로 둔다.** 한 사람이 휴대폰과 태블릿을 함께 쓰는 것은 정상이고, 휴대폰 두 대가
막아야 할 쪽이다. 그래서 `phone` 자리와 `tablet` 자리를 따로 두고, 같은 종류의 새 기기만 그 자리의
이전 기기를 밀어낸다. 종류 판정은 네이티브 모듈 없이 한다 — iOS는 기기가 스스로 말해 주고
(`Platform.isPad`), 안드로이드는 플랫폼 자신의 태블릿 기준인 짧은 변 600dp를 쓴다(sw600dp 한정자와
같은 값). **모르는 플랫폼은 휴대폰으로 센다** — 느슨하게 세면 자리가 하나 더 생긴다.

**마지막에 로그인한 기기가 이긴다.** 새 기기를 거부하는 쪽이 더 강해 보이지만, 폰을 잃어버리거나
고장 난 사람이 제 계정에 못 들어가고 사람이 풀어 줘야 한다. 이쪽은 기기 교체가 저절로 해결되면서도,
두 사람이 동시에 쓰면 서로를 끊어 내 결국 한 명만 남는다 — 막으려던 것은 그대로 막힌다.

| 조각 | 자리 | 하는 일 |
| --- | --- | --- |
| 판단 규칙 | `src/domain/deviceGuard.ts` | `ok` / `claim` / `kicked` / `unknown` 네 갈래. 순수 함수 |
| 종류 판정 | `src/domain/deviceKind.ts` | `phone` / `tablet`. iOS는 isPad, 안드로이드는 600dp |
| 기기 식별자 | `lib/device.ts` | 첫 실행 때 만들어 저장하는 임의 값. 하드웨어 값을 쓰지 않는다 |
| 서버 등록 | `brt_claim_device(p_device, p_kind)` (0006) | definer·`auth.uid()`만 본다. **그 자리에 있던 기기를 돌려준다** |
| 등록 조회 | `brt_device` (user_id, kind) | 본인 행만 보인다(RLS). 종류가 늘어도 스키마가 그대로다 |
| 로그인 직후 | `adoptSession` | 그 자리에서 이 기기를 등록한다 |
| 앱 시작 | `init` | 등록된 기기가 다르면 로그아웃하고 `deviceKicked`를 세운다 |
| 알림 | `app/_layout.tsx` | 한 번 Alert로 알린다. 조용히 로그아웃하면 기록이 사라진 것으로 보인다 |

**실패는 열어 둔다.** 0005를 적용하지 않은 서버에서는 함수가 없다는 오류가 오는데, 그것으로 로그인을
막으면 기기 제한이 아니라 로그인 기능이 사라진다. 서버에 닿지 못한 것도 "다른 기기"로 읽지 않는다 —
지하철에서 앱을 연 사용자가 까닭 없이 로그아웃된다. 기기를 식별하지 못했을 때(`unknown`)도 쉰다:
빈 값으로 등록하면 모든 기기가 그 계정의 주인이 된다.

**이 제한이 막지 못하는 것**(사용자에게 그대로 알린다):
- **구독·유료 역본 공유** — 스토어에 붙어 있어 같은 Apple ID·Google 계정이면 복원으로 되살아난다. 복원 수단 제공은 애플 3.1.1 필수라 없앨 수도 없다
- **게스트 사용** — 계정이 없으므로 제한 밖이다. 다만 그쪽 기록은 서버에 올라가지 않는다
- **두 사람이 자리를 나눠 쓰기** — 한 명은 휴대폰, 한 명은 태블릿으로 쓰면 둘 다 로그인 상태가 된다. 태블릿을 허용한 대가이고, 막으려면 한 계정 한 기기로 되돌려야 한다
- **즉시 차단** — 끊긴 기기는 앱을 다시 열 때 알게 된다. 서비스 역할 키가 있어야 남의 세션을 즉시 끊을 수 있는데, 그 키는 앱에 둘 수 없다
- **재설치** — 식별자가 새로 생긴다. 같은 사람이 제 기기를 다시 등록하는 것뿐이라 해가 없다

### 3.8 메모·하이라이트·연말 리포트·위젯 도메인 규칙 (Plan FR-22·FR-25)

**메모와 하이라이트는 역본도 회차도 가리지 않는다.** 읽음 기록은 역본별이지만(§3.4a) 이것은 그렇지 않다 —
메모는 그 장을 읽고 든 생각이고 하이라이트는 그 절에 그은 줄이어서, 개역한글로 읽다가 WEB으로 바꿨다고,
1독을 마치고 2독에 들어갔다고 사라질 이유가 없다. 그래서 자연 키에 `version`도 `cycle`도 넣지 않는다
(`chapter_note`: 사용자+권+장, `verse_highlight`: 사용자+권+장+절). 이 선택의 근거는 `src/domain/note.ts` 머리에 적어 두었다.

**지운 메모는 본문을 비운다.** `deleted=1`만 세우면 지운 글이 기기에 그대로 남는다. 메모는 사용자가 쓴 글이라
플래그만 세우는 soft-delete로는 부족해, 지울 때 `body`를 빈 문자열로 덮는다. 행은 남겨 두어야 나중에 동기화가
"지웠다"를 전할 수 있다(`dirty` 열을 미리 둔 이유).

**로컬 스키마 v3**은 새 표 둘만 더한다. 옮길 데이터가 없어 v2의 이전 절차(이름 바꾸기→생성→복사→버리기)가 필요 없고,
`CREATE TABLE IF NOT EXISTS`로 끝난다.

**연말 리포트는 날짜를 되돌려 확인한다.** 형식(`YYYY-MM-DD`)만 보면 `2026-02-30`이 통과해 조용히 틀린 통계가 된다.
`Date`로 만들었다가 다시 문자열로 되돌려 같은 날인지 본다. 다 읽은 책은 역본을 합쳐 세고(개역한글로 반, WEB으로 반
읽어도 다 읽은 것이다), 가장 많이 읽은 달이 동률이면 앞선 달로 둔다.

**위젯은 받은 것만 그린다.** `'widget'` 디렉티브가 붙은 컴포넌트는 별도 번들로 컴파일되어 격리된 런타임에서 돌고,
훅·상태·비동기를 쓸 수 없으며 DB도 번역표도 읽을 수 없다. 그래서 숫자는 도메인(`widgetSnapshot`)이 다듬고
글자는 앱이 지금 언어로 만들어 props로 넘긴다. 위젯 안에는 오류를 알릴 자리도, 사용자가 고칠 방법도 없어서
NaN 하나가 넘어가면 홈 화면에 빈 칸이 박힌다 — 못 믿을 값은 들어가기 전에 막는다.

위젯에 들어가는 진도는 **홈 화면이 이미 센 값**이다. 위젯이 따로 세면 같은 날 앱과 위젯의 숫자가 어긋나고,
사용자는 어느 쪽이 맞는지 알 수 없다. 값이 지난번과 같으면 `reload`를 부르지 않는다 — 체크 하나마다 부르면
iOS가 위젯 갱신 예산을 깎아 정작 필요할 때 멈춘다. 프리미엄이 끝나면 빈 상태로 되돌린다(결제가 끝난 뒤에도
마지막 진도가 홈 화면에 남아 있으면 안 된다).

`expo-widgets`는 네이티브 모듈이라 정적으로 import하지 않는다. Expo Go에서는 불러오는 것만으로 터지고,
그러면 홈 화면이 위젯과 함께 죽는다 — 광고·결제와 같은 방식으로 늦게 불러오고 실패하면 위젯 없이 간다.

**늦게 불러오고 try/catch로 감싸는 것만으로는 부족하다**(2026-12-13 Expo Go 로그에서 확인). Metro의
require는 모듈 수준에서 던진 예외를 `ErrorUtils.reportFatalError`로 **먼저** 보고하고(개발 중 빨간 화면)
호출부에는 `undefined`를 돌려준다. 그래서 감싸 둔 catch가 보는 것은 "모듈 없음"이 아니라
"undefined의 default 읽기"이고, 사용자는 이미 빨간 화면을 본 뒤다. 그러므로 **있는지 먼저 묻고 그때만
require한다** — 판단은 `src/domain/nativeGate.ts`(`gateLoad`), 묻는 일은 `lib/native/available.ts`
(`hasTurboModule` / `hasExpoModule` / `isExpoGo`)가 맡는다. 결제(react-native-iap)는 모듈을 들고 있다가
호출하는 순간 Expo Go를 보고 스스로 `console.error`와 함께 던지므로, 그쪽은 **부르기 전에** `isExpoGo()`로
막는다. 어느 쪽이든 그 기능만 빠지고 화면은 그대로 뜬다.

| 기능 | 무엇이 있는지 묻는가 | 없을 때 |
|------|--------------------|---------|
| 네이티브 광고 | TurboModule `RNGoogleMobileAdsModule` | 광고 자리를 그리지 않는다 |
| 홈 위젯 | Expo 모듈 `ExpoWidgets` | 위젯 갱신을 건너뛴다 |
| 스토어 결제 | `isExpoGo()` | 연결을 시도하지 않고 무료로 둔다 |

| 미결 | 내용 |
|------|------|
| 번들 식별자 | `app.json`에 `ios.bundleIdentifier`·`android.package`가 없다. 위젯 익스텐션의 번들 ID(`<앱 ID>.ExpoWidgetsTarget`)와 App Group(`group.<앱 ID>`)이 이 값에서 나오므로 빌드 전에 정해야 한다 |
| 동기화 | §3.8a에서 붙였다. 서버 표를 만들려면 `supabase/migrations/0003_notes.sql`을 적용해야 한다 |
| 검증 | 위젯 실동작은 EAS 개발 빌드에서만 확인할 수 있어 아직 보지 못했다 |

### 3.8a 메모·하이라이트 서버 동기화 (Plan FR-22, 분석서 G-1)

메모를 기기에만 두면 **폰을 바꾼 사용자는 자기가 쓴 글을 잃는다.** 읽음 기록은 다시 체크할 수 있지만
메모는 그 사람이 쓴 문장이라 되살릴 길이 없다. 그래서 `reading_log` 하나뿐이던 동기화 경로를
`chapter_note`·`verse_highlight`까지 넓혔다(`supabase/migrations/0003_notes.sql`).

**규칙은 읽음 기록과 같다** — push(로컬 우선) → pull(LWW + dirty 보호). 세 벌로 복사하지 않고
`Syncable` 한 틀에 한 번만 적었다(`src/services/syncService.ts`). 규칙이 한쪽에서만 바뀌면
기기끼리 조용히 어긋나는데, 그 어긋남은 사용자가 글을 잃은 뒤에야 드러난다.

**엔티티마다 동기화 커서가 따로다.** 메모 쪽이 터져도(서버에 표가 아직 없는 설치 등) 읽음 기록은
이미 올라간 자리에 남고, 다음 동기화가 남은 것만 이어 간다. 메모·하이라이트의 커서 키에는 역본이 없다 —
이 둘은 역본을 가리지 않으므로 역본이 늘어도 지나간 행을 다시 받을 이유가 없다(`reading_log`는 그 반대, §2.3).

| 규칙 | 내용 |
|------|------|
| 동률 타이브레이커 | `updated_at`이 같으면 **내용이 있는 쪽**이 이긴다. 읽음 기록의 "`read=true` 우선"과 같은 성격이다 — 사람이 쓴 글을 잃는 쪽이 지운 상태를 한 번 늦게 받는 쪽보다 아프다 |
| 지움 전파 | soft-delete(`deleted`)를 올린다. 지운 사실이 안 가면 다른 기기가 다음 pull에서 그 메모를 되살린다. 올리는 본문은 빈 문자열이다(§3.8) |
| 서버 값 재검증 | pull한 본문을 로컬 규칙으로 다시 다듬는다(`normalizeNoteBody`) — 빈 글은 "지움", 상한을 넘는 글은 자른다. 서버를 믿고 그대로 넣으면 길이 상한이 로컬에만 있는 셈이 된다 |
| 하이라이트 색 | 팔레트로 좁히지 **않고** TEXT로 보관한다. 색을 더한 다음 판이 올린 행을 지금 판이 버리면 그 기기의 하이라이트가 사라진다. 팔레트 밖 색은 화면에 넣기 전에 걸러진다(`getChapterHighlights`) |
| 게스트 이관 | `reassignUser`가 `chapter_note`·`verse_highlight`도 옮긴다. 빠뜨리면 게스트가 쓴 메모가 로그인 직후 사라져 보인다(행은 남지만 `'local'` 소유라 꺼낼 길이 없다) |
| 행 id 재생성 | 이관할 때 `id`도 새 소유자 기준으로 다시 만든다. id에 소유자가 들어 있어(`naturalKey`·`chapterNoteKey`) 그냥 두면, 로그아웃한 뒤 같은 장을 다시 건드릴 때 새 id가 이관된 행과 부딪혀 INSERT가 PRIMARY KEY 위반으로 **터진다** — 업서트의 `ON CONFLICT`는 자연 키를 보므로 이 충돌을 받아 주지 않는다 |

**로그인은 아직 필수가 아니다.** 메모는 게스트도 쓸 수 있고, 로그인하면 그 글이 서버로 올라간다.
로컬 전용 기능을 계정 뒤에 숨기면 App Store 5.1.1(v)(계정 기반 기능이 아니면 로그인 없이 쓰게 할 것)에
걸리므로, 백업이 실제로 되는 지금 시점에야 "로그인하면 백업된다"는 안내가 정직해진다. 게이트를 세울지는
별 문제다(미결).

---


### 3.5b 회독을 깊이로 센다 (FR-58)

회독을 "몇 번째 회차인가"로 세면 부분 목표를 읽는 사람의 기록을 말할 수 없다. 시편·잠언만
읽는 사람은 1,189장을 채울 일이 없고, 시편·잠언 1회독과 모세오경 1회독을 더해 "성경 0.3회독"
이라 부르면 거짓말이 된다.

그래서 장별 깊이(읽은 횟수)를 바탕으로 범위를 정해 놓고 센다.

> 어떤 범위의 회독 수 = 그 범위에 든 모든 장의 깊이 중 **최솟값**

| 자리 | 하는 일 |
|---|---|
| `src/domain/cycleDepth.ts` | `cyclesInRange` / `cyclesByBook` / `nextCycleProgress` (순수 함수) |
| `src/domain/cycle.ts` | `depthByChapter` — 기록에서 장별 깊이를 뽑는다 |
| `app/stats.tsx` | 성경 전체 N독(무료) + 권별 회독(프리미엄) |
| `src/domain/entitlement.ts` | `bookCycles` 권한 |

**무료와 프리미엄의 선**: 사용자가 만든 기록 자체(전체 N독)는 무료로 보여 준다. 프리미엄은
그 기록을 **권별로 정리해 보여 주는 화면**이다. 자기가 읽은 것을 보려고 돈을 내게 하지 않는다.

**회차와 회독은 다른 것이다 (FR-59)**

- **회차**는 기록이 들어가는 칸이다. 같은 장을 다시 읽으려면 들어갈 칸이 있어야 한다
- **회독**은 사람에게 보여 주는 수다. 깊이에서 센다

그래서 회차 승급을 **지금 목표의 범위** 기준으로 바꿨다. 목표에 든 장을 한 바퀴 다 읽으면
다음 회차가 열리고, 그때부터 같은 장을 다시 읽은 것이 깊이로 쌓인다. 목표가 전체면 예전과
같은 규칙(1,189장)이다.

| 자리 | 하는 일 |
|---|---|
| `completedPassesInRange` | 그 범위를 다 읽은 회차의 수. 빈 범위는 0(끝없이 오르는 길을 막는다) |
| `openNextPass` (store) | 장 쓰기·목표 변경 두 경로가 쓰는 하나의 승급 자리 |
| `recomputeCycleState` | 동기화 뒤 재계산. `Math.max`로 **회차를 내리지 않는다** |
| `pass.opened*` | 점이 비워진 까닭을 알리는 문구 |

**아직 막지 못한 것**

- 새 회차가 열리면 목표 밖 책의 점도 함께 비워진다. 그 기록은 깊이와 통계에 남지만, 트래커
  화면에서는 보이지 않는다
- 역본이 다르면 기록도 다르다. 회차는 역본별로 오른다. 반면 전체 통독 횟수는 역본을 합친
  깊이로 센다 — 무엇으로 읽었든 성경을 읽은 것이다

## 4. API 명세 (API Specification)

> Supabase는 테이블 생성 시 **REST + Realtime을 자동 제공**하므로 별도 서버 구현 없음. 클라이언트는 `@supabase/supabase-js`로 접근하고, 복잡 집계는 **RPC(Postgres 함수)** 로 처리.

### 4.1 데이터 접근 (services 레이어)

| 유스케이스 | Supabase 호출 | 비고 |
|------------|---------------|------|
| 읽음 체크/해제 | `from('reading_log').upsert({...}, {onConflict:'user_id,version,cycle,book_order,chapter'})` | 멱등. 역본·회차 포함(§3.4a) |
| 증분 pull | `from('reading_log').select().gt('updated_at', lastSynced)` | 동기화 |
| 메모 저장 | `from('brt_chapter_note').upsert({...}, {onConflict:'user_id,book_order,chapter'})` | 역본·회차 없음(§3.8a) |
| 하이라이트 저장 | `from('brt_verse_highlight').upsert({...}, {onConflict:'user_id,book_order,chapter,verse'})` | 색은 TEXT(§3.8a) |
| 프로필 | `from('profile').upsert()` / `.select().single()` | 온보딩 |
| streak/achievement | `upsert` | last-write-wins |
| 실시간 | `channel('reading_log').on('postgres_changes', ...)` | 멀티 기기 |

### 4.2 RPC (집계 — 선택, 통계 화면)

```sql
-- 한 역본의 현재 회차(current_cycle) 기준 전체/구약/신약 진행률
-- (DM-6: cycle 미필터 시 2독+ 사용자 100% 초과 버그 / §3.4a: 역본 미필터 시 두 역본이 섞여 같은 버그)
-- 역본에 기본값을 두지 않는다: 빠뜨린 호출이 조용히 개역한글 숫자를 받으면 안 된다
-- security invoker + auth.uid(): definer로 두면 인자로 받은 p_user가 누구든 그 진도를 돌려준다
create function progress_summary(p_user uuid, p_version text)
returns table(total int, read int, ot_read int, nt_read int)
language sql security invoker set search_path = public, pg_temp as $$
  select 1189,
    count(*) filter (where rl.read),
    count(*) filter (where rl.read and rl.book_order <= 39),
    count(*) filter (where rl.read and rl.book_order >= 40)
  from reading_log rl
  -- left join: 처음 펴 본 역본은 회차 행이 아직 없다 (inner join이면 전부 0으로 보인다)
  left join reading_cycle rc on rc.user_id = rl.user_id and rc.version = rl.version
  where rl.user_id = p_user and rl.user_id = auth.uid() and rl.version = p_version
    -- 회차 행이 없으면 기록에서 직접 센다. 1로 고정하면 3회독 중인 사람이 100%를 받는다
    and rl.cycle = coalesce(rc.current_cycle,
      (select max(l.cycle) from reading_log l where l.user_id = p_user and l.version = p_version));
$$;
```

> **진행률 기준 (DM-6 / §3.4a)**: 모든 진행률 계산은 **고른 역본의 현재 회차(`current_cycle`)** 기준. 전체 누적(회독 깊이)은 별도 집계로 분리 — 현재 회차 진행률과 혼용 금지.

> 오프라인에서는 동일 계산을 `src/domain/progress.ts` 순수 함수로 수행(서버 RPC는 통계 화면 가속·검증용).

### 4.3 인증 (Auth)

| 흐름 | API |
|------|-----|
| **전화번호 가입/로그인(기본)** | `supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser } })` → `verifyOtp({ phone, token, type: 'sms' })` — §3.7a |
| 이메일 가입/로그인(예전 계정) | `supabase.auth.signUp` / `signInWithPassword` |
| 소셜 (Apple/Google) | `supabase.auth.signInWithIdToken` (Expo AuthSession) |
| 세션 영속 | `expo-secure-store` 어댑터 (토큰 안전 저장) |
| 게스트→로그인 병합 | 로컬 `reading_log`·`verse_log`·`reading_cycle`·`chapter_note`·`verse_highlight`를 로그인 후 user_id로 재라벨(id 재생성 포함) 후 push — §3.8a |

---

## 5. UI/UX 설계

### 5.1 화면 흐름 (Figma App 프레임 매핑)

```
00 Start → 01 Onboarding(Translation→Plan→Reminder) → [Auth Sign in/up]
        → (tabs) 02 Home ──┬── 03 Tracker (Chapters, 장르별 점 매트릭스)
                           │        └── 04 Verse drilldown (절 그리드)
                           ├── 05 Stats / Overview(progress map)
                           ├── Tracker Hub (분류별 진행)
                           ├── Reader (KRV 본문)
                           └── 07 More
   완독/배지 → 06 Completed · Badge unlocked(modal) · Share card
   (Phase 2) Group dashboard · Leaderboard · Challenges
   States: offline/sync/loading/error · QT(coming soon)
```

### 5.2 핵심 컴포넌트 — 비례 점 매트릭스 (Plan §4.3)

| 컴포넌트 | 책임 | 위치 |
|----------|------|------|
| `DotMatrix` | 장르별 행=책/열=장 렌더 (react-native-svg). 점 크기 입력 = `ChapterDotMeta.sizeStep`(**장 길이=절 수 파생**, §3.2.1) | `components/tracker/` |
| `ChapterDot` | 점 1개. 반지름=sizeStep(소/중/대)→{r0,r1,r2}, 채움=읽음(잉크검정)/안읽음(연회색), 히트박스 확대(원칙 6) | `components/tracker/` |
| `VerseGrid` | 한 장 → 절 점 그리드(드릴다운), 절번호 표기. 점 크기 입력 = `VerseDotMeta.sizeStep`(**절 글자수 단계**, `verse-length-steps`) | `components/tracker/` |
| `ProgressRing` | 전체 원형 게이지 (% + 남은 장) | `components/progress/` |
| `BookProgressBar` | 책별 진행 바 (Tracker Hub) | `components/progress/` |
| `StreakCalendar` | 연속일 히트맵 | `components/streak/` |
| `BadgeShelf` | 배지 진열(미획득 실루엣) | `components/achievement/` |

**렌더 규칙**(결정론적): 모바일 기본 **10열 wrap**(시편 등 가로 스크롤 방지), 태블릿 15~20열. 점 반지름은 `sizeStep`(0/1/2)→`{r0,r1,r2}` 상수 매핑. 배경은 종이색(off-white) 고정.

**회독 누적 렌더 (Plan §4.4, §3.5)**: 점 채움은 읽음/안읽음 이진이 아니라 **누적 회독 깊이(depth = 그 장을 읽은 회차 수)** 를 무채색 농담/링으로 표현 → 깊을수록 진한 잉크. `DepthByChapter`를 입력으로 받아 `depthToInkStep`으로 단계화. "현재 회차만 보기 / 전체 누적 보기" 토글(추후). 회차 완성 시 Completed·Badge 모달 연출.

**체크 단위(절/장) 전환 (Plan FR-42)**: `settings.checkUnit`이 `verse`면 점 탭은 절 그리드로 들어가고, `chapter`면 점 탭이 그 장을 바로 체크한다. 장 단위 체크는 `setChapterUnitRead`가 **한 트랜잭션에서 장 행과 그 장의 절 행을 함께** 맞춘다 — 그렇지 않으면 "장 읽음 ⇒ 절 전부 읽음"을 강제하는 `reconcileChapters`가 체크를 되돌린다. 해제는 행 삭제가 아니라 `read=0, dirty=1` soft-delete로 두어 동기화에 실린다.

**드래그 체크·해제 (Plan FR-42)**: 점을 좌우로 끌면 지나간 점을 한 번에 체크·해제한다. 히트 테스트는 순수 함수로 분리(`src/domain/dotGrid.ts`: `dotFromDelta`, `dotsBetween`, `shouldStartDrag`)해 테스트 가능하게 두고, 컴포넌트는 PanResponder와 ref 상태만 맡는다.

- **기준은 손가락을 내려놓은 셀**이다. 그 셀의 `Pressable`이 `onPressIn`에서 자기 번호를 적고, 이후에는 **거기서부터의 상대 이동량**(`gestureState.dx/dy`)만으로 위치를 계산한다. 격자의 화면 좌표를 재지 않으므로(의도적으로 `measureInWindow`를 쓰지 않는다) 스크롤 위치, 상태바 높이, 플랫폼별 `pageY` 기준 차이에 흔들리지 않고, 비동기 측정 콜백이 제스처보다 늦게 도착해 엉뚱한 점을 건드리는 경로도 없다.
- **의도(체크/해제)는 눌린 첫 점에서 정해져 드래그 끝까지 유지**된다 — 미독 점에서 시작하면 끝까지 체크, 읽은 점에서 시작하면 끝까지 해제. 되돌아와도 깜빡이지 않는다. 첫 점이 실제로 누른 점과 늘 일치해야 하는 이유: 장 단위 해제는 그 장의 절 기록까지 되돌리므로 한 칸만 어긋나도 손실이 크다.
- 좌표가 띄어 들어와도 **사이를 보간**(`dotsBetween`)해 빠르게 쓸었을 때 지나간 점을 빠뜨리지 않는다.
- **세로 움직임은 스크롤에 양보**한다(`shouldStartDrag`: 가로 변위 > 8px && 가로 > 세로). 점 격자가 긴 ScrollView 안에 있어, 세로를 가져가면 화면을 넘길 수 없다. 반대로 드래그가 시작된 뒤에는 JS·네이티브 양쪽에서 책임자를 넘기지 않는다(`onPanResponderTerminationRequest: false`, `onShouldBlockNativeResponder: true`) — 중간에 빼앗기면 절반만 체크된 상태로 남는다.
- **무거운 뒷처리는 드래그 종료 시 1회**(`onSetEnd` → `flushChapterWrites`). 드래그 중에는 DB 쓰기와 읽음 키 갱신만 한다. 점마다 전체 집계(회차·배지·스트릭)와 동기화를 돌리면 JS 스레드가 막혀 제스처 샘플이 끊긴다.
- **쓰기도 한 문장으로**: 장 단위 체크는 절 행을 최대 176개(시편 119편) 쓴다. `setVersesRead`가 100행씩 묶어 한 `INSERT ... ON CONFLICT`로 보낸다(행마다 바인딩 9개 → 900개로 SQLite의 보수적인 한도 999 안).
- **다시 그리는 범위는 책 한 줄**: 트래커 한 화면에 점이 1,189개다. `BookDotRow`가 책별 읽음 상태를 `'1'/'0'` 문자열 하나로 받아 `React.memo`로 걸러내므로, 장 하나를 체크해도 그 책만 다시 그린다.

**시스템 뒤로가기 제스처와의 충돌 (FR-42 보강)**: 가로 드래그는 플랫폼의 뒤로가기 손짓과 같은 방향·같은 자리에서 일어난다. iOS는 왼쪽 약 30pt에서 시작하는 가로 끌기를 스와이프 백으로 가져가고, 안드로이드 10+는 **양쪽** 가장자리 24dp(민감도 설정에 따라 더)를 가져간다. 점 격자가 `32pt × 10열 = 320pt` 고정이고 화면 패딩이 20이던 동안 첫 열은 x 20~52에 놓여 왼쪽 띠와 겹쳤고, 360dp 안드로이드에서는 마지막 열(340)이 오른쪽 띠(336~)까지 넘어가 **양쪽 열이 모두** 먹지 않았다. `onShouldBlockNativeResponder: true`로도 막을 수 없다 — 네이티브 엣지 제스처는 JS가 가로 8px를 보고 드래그라고 판정하기 전에 이미 전환을 시작한다. "길게 눌러 드래그"도 답이 아니다: iOS 엣지 제스처는 지연과 무관하게 움직임에서 인식된다. 세 가지로 푼다.

1. **열 수를 화면 폭에서 계산한다**(`fitCols`, `src/domain/dotGrid.ts`). 양옆에 `GESTURE_GUTTER = 40`pt 이상이 남는 최대 열 수를 고르고 10열을 넘지 않는다(점이 흩어지면 한 책을 한눈에 못 본다). 칸을 좁히는 대신 열을 줄인다 — 점이 작아지면 누르기 어려워진다. 393pt → 9열, 360dp → 8열, 320pt → 7열. 아주 좁은 화면에서는 띠보다 읽기를 앞세워 최소 5열을 지킨다. 격자는 가운데 놓고, 라벨(책 이름)을 따로 그리는 화면은 `useDotGridWidth()`로 같은 폭을 받아 점과 왼쪽 선을 맞춘다. 안드로이드 제외 영역(`setSystemGestureExclusionRects`)은 RN에 JS API가 없어 이 기하 조정이 유일한 방법이다.
2. **절 격자 화면은 스와이프 백을 끈다**(`gestureEnabled: false`). 스택으로 푸시된 화면이라 iOS 기본 스와이프 백이 켜져 있었고, 드래그가 가장 잦은 화면이다. 헤더의 ‹ 버튼이 이미 있어 돌아가는 길은 잃지 않는다. 트래커는 탭이라 스와이프 백 자체가 없다.
3. **끌지 않는 길을 둔다 — 범위 선택 모드**(`rangeMode`). 토글을 켜고 시작 점을 누르고 끝 점을 누르면 그 사이가 한 번에 적용된다(`dotsInRange`: 번호의 범위이므로 `dotsBetween`의 격자 경로와 달리 줄이 바뀌어도 사이가 빠지지 않는다). 의도(체크/해제)는 드래그와 같은 규칙으로 **시작 점**에서 정해진다. 같은 점을 다시 누르면 취소다 — 잡아 둔 뒤 그만둘 길이 있어야 한다. 모드를 끄거나 다른 장으로 옮기면 잡아 둔 점을 버린다. 범위 선택 중에는 드래그를 받지 않는다(두 방식이 같은 점을 다투면 결과를 예측할 수 없다). 손가락을 끌지 않으므로 어느 가장자리에서도 시스템 제스처와 겹치지 않고, 10열을 두 줄 넘기는 범위(1~25절)는 드래그보다 오히려 빠르며 스크린리더에서도 쓸 수 있다. 시작 점으로 잡아 둔 칸은 배경으로 표시하고 `accessibilityState.selected`로도 알린다.

드래그는 남겨 둔다 — 띠를 피한 뒤에는 가장 빠른 길이다. 다만 **유일한 길은 아니다**: 같은 일을 탭만으로 할 수 있어야 접근성과 한 손 조작이 선다.

### 5.3 상태/접근성

- 빈 상태(Home empty), 로딩/오프라인/동기화/에러(States 프레임) 별도 처리.
- 색맹 대비: 읽음/안읽음을 색이 아닌 **채움(명도)**로 구분(무채색 정책과 일치).
- 글꼴 확대·명도 대비 WCAG AA, 점이 작아도 탭 영역 ≥ 44pt.

---


### 5.4 달력(기록) 탭 (FR-60)

트래커는 "성경 어디를 읽었나"를 책 순서로 보여 준다. 달력은 같은 기록을 **날짜 순서로** 본다.
매일 읽는 사람에게는 이쪽이 자기 습관을 보는 자리다.

| 자리 | 하는 일 |
|---|---|
| `getMonthReadEvents` | 한 달치 장·절 행을 한 번에. 역본을 가리지 않는다 |
| `src/domain/monthGrid.ts` | 일요일로 시작하는 칸 배치. 다른 달은 빈칸으로 둔다 |
| `src/domain/dayLog.ts` | 이어진 것끼리 묶기(`chapterRanges` / `verseRanges`) |
| `src/domain/readingLabel.ts` | 덩이를 한 줄로. 시편만 '편', 나머지는 '장' |
| `app/(tabs)/calendar.tsx` | 달력 + 고른 날의 기록 |

**어느 기록을 보여 주는가**는 사용자의 체크 단위가 정한다.

- **장 단위(기본·무료)**: `reading_log` → "시편 1~3편"
- **절 단위(프리미엄)**: `verse_log` → "시편 1편 1절~2편 3절"

장 단위로 체크해도 절 행까지 함께 쓰이므로(`setChapterUnitRead`) 절 쪽이 언제나 더 자세하다.
반대로 절만 체크한 반쪽 장은 장 행이 없다. 그래서 두 목록을 모두 받아 두고 화면이 고른다.

**묶는 규칙은 하나다.** 바로 다음 자리면 잇고, 하나라도 건너뛰면 끊는다. 장을 넘겨 잇는 것은
앞 장을 **끝까지** 읽었을 때만이다 — 그렇지 않으면 건너뛴 절이 읽은 것처럼 보인다.

**점은 읽은 날에만 찍는다.** 안 읽은 날은 비워 둔다. 빈 자리가 더 정직하고, 다그치지 않는다.

### 5.5 본문에서의 손짓 — 넘기기와 절 고르기 (FR-62·FR-64·FR-65)

본문 화면에서 손가락이 할 수 있는 일이 셋이다. 셋 모두 **세로로 끄는 손짓**과 겹치므로
(그것은 스크롤이다) 언제 누구의 차례인지 정해 두어야 한다.

| 손짓 | 하는 일 | 스크롤과 어떻게 가르는가 |
|------|---------|--------------------------|
| 절을 짧게 누름 | 그 절에 메모 (FR-65) | 누르고 떼는 동안 움직임이 없다 |
| 끝에서 올리기 2번 | 다음 장 (FR-62) | 손을 뗀 **뒤에** 센다. 끝에 닿아 있을 때만 |
| 길게 누르고 끌기 | 여러 절에 줄 긋기 (FR-64) | 길게 누른 뒤에만 손짓을 가져온다 |

**끝에서 두 번인 이유.** 한 번에 넘기면 마지막 절을 읽기도 전에 화면이 바뀐다. 첫 번째
손짓에는 "한 번 더 올리면 다음 장"을 한 줄로 알린다 — 보이지 않는 손짓은 없는 기능이다.
두 번째가 1.5초를 넘겨 오면 이어진 손짓이 아니라 다시 읽으러 온 사람이므로 처음부터 센다
(`src/domain/overScroll.ts`). 책의 마지막 장에서는 세지 않는다 — 아래 이동 버튼과 같은 범위다.

**절을 끄는 자리는 화면이 재어 준다.** 절마다 글 길이가 달라 위치를 계산으로 알 수 없으므로
각 줄이 `onLayout`으로 제 띠를 적어 두고, 도메인은 "이 위치에 있는 절"만 답한다
(`src/domain/verseSelect.ts`). 띠 사이 여백은 가장 가까운 절로 본다 — 여백에서 선택이
끊기면 범위가 중간에서 빈다. 고르는 동안에는 스크롤을 멈추고(`scrollEnabled=false` +
`onPanResponderTerminationRequest: false`), 고른 범위는 state와 ref 양쪽에 둔다. 손을 떼는
순간은 다시 그려지기 전일 수 있어 그때 읽은 state가 한 박자 낡을 수 있기 때문이다.

**메모는 절에 붙는다.** 지금까지 메모는 장마다 하나였다. 절을 눌러 적게 하려면 같은 장에
여러 메모가 있어야 하므로 메모의 자리에 절을 넣었다 — `chapter_note.verse`가 **0이면 장 전체
메모**(본문 위 메모 아이콘), 1 이상이면 그 절의 메모다. 표를 따로 만들지 않은 이유는 글·지우기·
동기화 규칙이 완전히 같고, 메모 목록이 둘을 한 줄기로 보여 줘야 하기 때문이다.

로컬은 스키마 v4에서 표를 새로 만들어 옮겨 담는다(SQLite는 UNIQUE를 뒤에 바꿀 수 없다).
옛 메모는 verse 0으로 가고 **id도 절이 들어간 모양으로 다시 쓴다** — 그러지 않으면 같은 장의
절 메모와 id가 부딪힌다. 같은 이유로 `reassignUser`의 id 재생성 식에도 절이 들어간다
(이 누락은 테스트가 잡았다). 서버는 0008에서 기본 키를 `(user_id, book_order, chapter, verse)`로
바꾼다 — upsert가 찾는 것이 이 제약이다.

### 5.6 결제 없이 준 프리미엄 (FR-63)

테스터, 교회에 드리는 계정, 사과의 뜻으로 드리는 기간은 스토어 결제로 표현할 수 없다.
결제는 스토어 계정에 붙고, 우리가 만들어 줄 수도 없다. 그래서 서버에 "이 계정에 언제까지"를
적어 두고 앱이 읽는다(`brt_premium_grant`, 0007).

| 규칙 | 왜 |
|------|-----|
| 앱에는 쓰기 길이 없다 (RLS select만, 표 권한도 select만) | 앱이 스스로에게 프리미엄을 줄 수 있으면 그것은 권한이 아니다 |
| 구매가 부여를 이긴다 | 돈을 낸 사람의 요금제를 덮으면 마이페이지에 "증정"으로 보이고 갱신·해지 안내가 사라진다 |
| 부여로 열린 권한은 `plan`이 null | 요금제가 아니기 때문이다. 화면은 그것으로 알아보고 "선물로 받은 프리미엄"이라 말한다 |
| 조회에 실패하면 스토어 권한을 그대로 둔다 | 부여를 못 읽었다고 결제한 사람의 권한까지 막을 수 없다 |
| 부여 권한은 캐시하지 않는다 | 기록이 서버에 있고, 캐시에 넣으면 거둬들일 길이 마땅찮다 |

기한(`until`)은 null이면 무기한이고, 읽을 수 없는 값이면 **준 적 없는 것으로 본다** —
읽히지 않는 값으로 권한을 열지 않는다.

### 5.7 성취 배지 백 개와 리포트의 해 (FR-66·FR-67)

열두 개짜리 목록은 한두 달이면 바닥이 보인다. 다 모은 사람에게는 더 볼 것이 없고,
그 뒤로 배지는 아무 말도 하지 않는다. 그래서 백 개를 **계열**로 쌓았다.

| 계열 | 수 | 문턱 |
|------|----|------|
| 쌓은 장 | 11 | 1 → 10,000 (1,189는 성경 전체 장수) |
| 이어 읽기 | 10 | 3일 → 1,000일 |
| 읽은 날 | 8 | 10일 → 1,000일 |
| 하루에 | 6 | 3장 → 50장 |
| 완독한 권 | 10 | 1권 → 66권 |
| 묶음 완독 | 10 | 오경·역사서·시가서·대선지서·소선지서·복음서·바울서신·공동서신·구약·신약 |
| 회독 | 10 | 1독 → 50독 |
| 책마다 | 20 | 길이도 성격도 제각각인 스무 권 |
| 메모와 줄 | 10 | 메모 1→300, 하이라이트 1→300 |
| 발자취 | 5 | 새해 첫날·성탄절·주말 이틀·한 달 모두·돌아온 사람 |

설계에서 정한 것들:

| 규칙 | 왜 |
|------|-----|
| 계열로 묶어 보여 준다 | 백 개를 한 격자에 쏟으면 무엇을 향해 가는지 알 수 없다. 묶으면 "읽은 날"은 모았고 "회독"은 이제 시작이라는 것이 보인다 |
| 완독 판정은 역본·회차를 가로지른 읽음으로 본다 | 개역한글로 반, WEB으로 반을 읽었어도 그 책은 읽은 것이고, 2독을 시작했다고 1독 때 받은 배지를 거둬들이지 않는다 |
| 날짜 성격은 도메인에서 판정한다 | 읽은 날 목록 하나로 읽은 날 수·하루 최다·발자취 다섯이 모두 나온다. 날짜는 정렬해서 본다 — 조회 순서에 따라 "돌아온 사람"이 붙었다 떨어지면 안 된다 |
| 한 번에 여럿이 열리면 목록 뒤쪽을 알린다 | 목록은 쉬운 것에서 귀한 것 순이다. 시편을 끝낸 사람에게 "열 장"을 보여 주지 않는다 |
| 책 이름은 도메인에 그대로 적는다 | 도메인은 데이터를 모르는 자리이고, 성경 66권의 이름은 바뀌지 않는다 |
| 이름·설명은 두 말을 나란히 들고 다닌다(`BadgeText`) | 백 개 × 두 줄을 i18n 사전에 흩어 놓으면 문턱과 이름이 멀어져, 문턱을 고칠 때 이름이 따라오지 않는다. 배지 화면의 말(제목·획득 수·축하 문구)만 사전에 둔다 |
| 영어 이름도 서로 겹치지 않게 한다 | 같은 이름 둘이면 축하 화면에서 어느 쪽을 받았는지 알 수 없다 |
| 하나와 여럿을 가른다 | "Read 1 chapters"는 배지 이름값을 못 한다 |

연말 리포트에서 **앱이 없던 해는 고를 수 없다**(FR-67). 그 해의 리포트는 "0장"이 아니라
거짓말이다 — 그때도 성경을 읽었을 수 있는데 앱에 기록이 없을 뿐이고, 화면은 그것을
"읽지 않은 해"처럼 보여 준다. 첫 해는 2026년(시험 사용 기간)이고, 그때 쌓은 기록은 진짜이므로
남겨 둔다. 기기 시계가 첫 해보다 앞서 있어도 빈 줄을 주지 않고 그 해 하나를 준다.

### 5.8 앱 전체의 두 말 (FR-68)

말을 고르는 화면도 **어떤 말로든** 쓰여야 한다. 그래서 처음 켤 때는 기기가 이미 아는 것을
따르고(한국어 기기면 한국어, 아니면 영어), 틀렸을 때 첫 화면에서 바로잡게 했다.

| 규칙 | 왜 |
|------|-----|
| 저장된 설정이 없을 때만 기기의 말을 따른다 | 한 번이라도 저장된 뒤에는 사람이 고른 말(또는 고르지 않고 둔 말)이 이긴다. 매번 기기를 물으면 사용자의 선택이 조용히 뒤집힌다 |
| 한국어가 아니면 영어 | 셋째 말이 없다. 프랑스어 기기에 한국어를 들이미는 것보다 영어가 가깝다 |
| Intl을 감싼다 | 기기의 말을 못 알아냈다고 앱이 서면 안 된다. 알아내지 못하면 한국어다(이 앱이 선 자리가 거기다) |
| 말 이름은 그 말로 적는다 | 모르는 말로 "Korean"이라 써 두면 고를 수 없다. 그래서 `한국어` / `English` |
| 첫 화면에서 고른 즉시 저장한다 | 뒤로 미루면 알아듣지 못하는 말로 쓰인 화면을 지나야 한다 |
| 시각·요일·날짜는 도메인에서 적는다 | 화면마다 제 배열을 들고 있으면 한쪽만 영어가 되는 날이 온다(`clockText`) |
| 결제 실패는 **열쇠**로 던진다 | 서비스 층은 화면의 말을 모른다. `t()`가 모르는 열쇠를 그대로 돌려주므로, 가게(스토어 SDK)가 준 글자는 옮기지 않고 지나간다 — 그것은 OS가 이미 옮긴 글자다 |
| 미리보기 화면의 사람 이름도 옮긴다 | 영어 화면에 한국어 이름만 늘어서 있으면 남의 앱처럼 보인다 |

사전(`lib/i18n.ts`)은 두 벌의 열쇠가 같아야 한다 — 빠진 열쇠는 한국어로 **조용히** 내려가
영어 화면에 한국어가 섞인다. `lib/i18n`은 스토어를 거쳐 네이티브 모듈을 끌어오므로 jest에서
실을 수 없어, 이 일치는 작업 때마다 스크립트로 센다(배지 100개처럼 도메인에 있는 글자는
테스트가 막는다).

### 5.9 함께 읽는 그룹 (FR-69·70·71)

그룹 진행을 보여 주려면 남의 진행을 알아야 한다. 이 하나가 이 기능 전체의 모양을 정했다.

| 규칙 | 왜 |
|------|-----|
| 읽음 기록은 아무에게도 열지 않는다. 각자 **제 요약만 올린다**(`brt_reading_stat`: 누적·이번 달·이어 읽기·그 달) | `brt_reading_log`를 같은 그룹 사람에게 열면 "누가 몇 월 며칠 몇 시에 무엇을 읽었는지"가 통째로 보인다. 교회 그룹에서 그것은 진행 공유가 아니라 감시다. 숫자 넷으로 그룹 화면이 모두 그려진다 |
| 요약을 볼 수 있는 사람은 **같은 그룹인 사람까지**(`brt_shares_group`) | 전체 공개 리더보드는 Phase 3이다. 그 전까지 내 숫자는 내가 들어간 그룹 밖으로 나가지 않는다 |
| 그룹·챌린지 모두 **들어온 그 시점의 누적을 기준선으로 박는다**(`start_chapters`) | 기준선이 없으면 이미 천 장을 읽어 둔 사람이 들어오는 순간 달성으로 잡힌다. "함께 90일"이 참이려면 오늘 들어온 사람과 어제 들어온 사람이 같은 자리에서 시작해야 한다 |
| 리더보드는 **이번 달**로 줄을 세운다 | 누적으로 세우면 늦게 들어온 사람은 영원히 꼴찌다. 그 줄은 격려가 아니라 체념을 만든다. 달이 바뀌면 0부터 — 그래서 요약에 `month`를 함께 올린다 |
| 쓰기는 모두 RPC (`brt_create_group`·`brt_join_group`·`brt_leave_group`·챌린지 셋) | 그룹은 멤버가 아닌 사람에게 보이지 않으므로(RLS) 코드로 들어가는 길이 표 조회로는 아예 열리지 않는다. **초대 코드를 고르는 쪽도 서버**여야 남의 코드를 미리 심어 두고 기다리는 일이 없다 |
| `brt_is_member` / `brt_shares_group`는 security definer | 권한이 아니라 **재귀** 때문이다. `brt_group_member`의 정책이 제 표를 다시 조회하면 정책이 정책을 불러 무한히 돈다. 함수 안에서는 정책이 다시 걸리지 않아 그 고리가 끊긴다. 대상은 언제나 `auth.uid()`라 남의 자리에서 묻는 길은 없다 |
| 멤버 목록은 RPC 하나로 (`brt_group_members`) | PostgREST가 `brt_group_member`와 `brt_reading_stat`을 엮지 못한다 — 둘 다 `auth.users`를 가리킬 뿐 서로를 가리키지 않는다. 멤버가 아닌 사람에게는 빈 목록이 아니라 **오류**를 돌려준다: "그룹이 비었다"와 "너는 볼 수 없다"는 다른 말이고 앱이 다르게 보여 줘야 한다 |
| 초대 코드 글자판에서 0·O·1·I·L을 뺀다 | 코드는 전화로 불러 주고 손으로 옮겨 적는 물건이다. 영과 오를 가려 적어야 하는 코드는 받아 적는 그 자리에서 실패한다. 대소문자·공백·붙임표는 앱과 서버가 모두 지운다 |
| 그룹 데이터는 **기기에 미러하지 않는다** | 읽음 기록과 다르다. 그룹 숫자는 남들과 함께 보는 것이라 어제의 값을 오늘의 것처럼 보여 주면 안 된다. 화면에 들어올 때 묻고, 못 물으면 못 물었다고 말한다 |
| 요약을 **먼저** 올리고 그룹을 읽는다 | 순서를 바꾸면 내 줄만 어제 숫자로 남는다. 올리지 못해도 그룹은 보여 준다 — 숫자가 조금 늦는 것이 화면이 비는 것보다 낫다 |
| 그룹 만들기만 프리미엄, 참여는 무료 | 교회 단위로 쓰는 기능이라 리더 한 사람이 값을 치르고 나머지는 초대만 받으면 된다. **이 경계는 앱에서만 막는다** — 서버는 스토어 영수증을 모르므로(부여만 안다) 서버에서 막으면 결제한 사람이 되레 막힌다. 알려진 한계로 둔다 |
| 리더가 떠나면 가장 먼저 들어온 사람이 리더가 되고, 마지막 한 사람이 떠나면 그룹을 지운다 | 아무도 없는 그룹이 초대 코드를 붙잡고 남아 있을 이유가 없다 |
| RPC 권한은 `revoke ... from public` 뒤에 **anon에서도 따로 거둬야 한다**(0010) | Supabase는 public 스키마 함수마다 anon·authenticated에게 EXECUTE를 **기본 권한으로 따로** 준다. public(유사 역할)에서 거두는 것으로는 그 명시적 권한이 사라지지 않아, 0009만으로는 로그인 없이도 `/rest/v1/rpc/...`를 부를 수 있었다. 데이터가 새지는 않았다(함수마다 `auth.uid()`가 null이면 끊는다) — 그래도 잠갔다고 믿는 문과 실제로 잠긴 문은 달라야 한다 |
| 초대 링크는 `/join/<code>`로 열고 **바로 넣지 않는다** | 링크를 누른 사람은 아직 그룹에서 쓸 이름을 고르지 않았다. 이름 없이 들어가면 남들 화면에 빈 자리가 남는다. 코드만 들고 참여 화면으로 넘긴다 |

서버 오류는 **열쇠로 옮겨** 보여 준다(`communityErrorKey`). `'invite code not found'`를 그대로
들이밀면 사용자는 제가 무엇을 잘못했는지 알 수 없고, 영어 화면에서도 서버 말투는 남의 말이다.
모르는 오류는 모른다고 말한다.

## 6. 에러 처리 (Error Handling)

| 상황 | 코드/유형 | 처리 |
|------|----------|------|
| 입력 검증 실패 | `VALIDATION` | zod 파싱, 폼 인라인 메시지 |
| 인증 실패 | `AUTH` (401) | 로그인 화면 리다이렉트, 세션 정리 |
| 네트워크 없음 | `OFFLINE` | 로컬 동작 유지, "오프라인" 배너, dirty 큐 적재 |
| 동기화 충돌 | `SYNC_CONFLICT` | last-write-wins 자동 해소, 사용자 무중단 |
| 서버 오류 | `SERVER` (5xx) | 지수 백오프 재시도(최대 N), 로깅 |

```typescript
interface AppError { code: 'VALIDATION'|'AUTH'|'OFFLINE'|'SYNC_CONFLICT'|'SERVER';
  message: string; cause?: unknown }
```

모든 외부 호출은 try/catch로 `AppError`로 정규화 후 상위 전파(전역 console.log 금지, 로거 사용).

---

## 7. 보안 고려사항 (Security)

- [x] **RLS 전면 적용** — 모든 사용자 테이블에 "본인 행만" 정책.
- [x] 인증 토큰 `expo-secure-store` 저장, 전송 HTTPS.
- [x] 입력 검증 zod (체크 payload, 온보딩).
- [x] 리더보드/그룹 노출은 명시적 옵트인(기본 private).
- [ ] (Phase 2) 그룹/친구 범위 RLS — `group_member` 조인 기반 가시성.

```sql
alter table reading_log enable row level security;
create policy "own rows" on reading_log
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- profile/streak/achievement/user_plan/reading_cycle/reading_mission 동일 패턴("본인 행만")
-- reading_plan: 공용 읽기 전용
create policy "plans readable" on reading_plan for select using (true);
```

---

## 8. 테스트 계획 (Test Plan)

### 8.1 범위

| 유형 | 대상 | 도구 |
|------|------|------|
| 단위 | `domain/` 진행률·streak·분량추천·점크기매핑 | Jest |
| 단위 | SQLite 쿼리(업서트/멱등/soft-delete) | Jest + better-sqlite(테스트) |
| 통합 | sync flush/pull, 충돌 해소 | Jest (Supabase mock/local) |
| 컴포넌트 | DotMatrix/ProgressRing 렌더·탭 | RN Testing Library |
| E2E | 온보딩→체크→진행률, 오프라인→동기화 | (선택) Detox |

### 8.2 핵심 테스트 케이스

- [ ] Happy: 장 체크 시 진행률·streak 즉시 갱신, 점 채움.
- [ ] 멱등: 같은 장 2회 체크 → reading_log 1행, 중복 없음.
- [ ] 오프라인: 비행기 모드 체크 → 재연결 시 dirty가 0이 되고 서버 반영.
- [ ] 충돌: 두 기기 같은 장 다른 시각 수정 → 최신 updated_at 승.
- [ ] Edge: 시편 150장 10열 wrap 렌더 60fps, 가로 스크롤 없음.
- [ ] streak: 자정 경계·하루 건너뜀 시 current 리셋, longest 유지.
- [ ] recommend: 계획 대비 밀림(catch-up) 시 남은 일수 재분배·일일 상한 적용, 앞서감(ahead) 시 가벼운 분량 제시, 계획 미선택 시 균등 분배(다음 미읽은 구간).
- [ ] 정적 데이터 무결성: 66권·장합 1189·`verses.length==chapterCount`·steps길이==totalVerses·키 매칭(시편 정규화) 전수 통과(§3.2.1).

> 목표 커버리지 80%+ (도메인 로직 우선).

---

## 9. 클린 아키텍처 (Clean Architecture)

### 9.1 레이어 구조 (Expo/RN 매핑)

| Layer | 책임 | 위치 |
|-------|------|------|
| **Presentation** | 화면·UI·hooks | `app/`, `src/components/`, `src/features/*/hooks/` |
| **Application** | 유스케이스·서비스·스토어 | `src/services/`, `src/stores/` |
| **Domain** | 엔티티·순수 규칙(진행률/streak/추천) | `src/types/`, `src/domain/` |
| **Infrastructure** | SQLite·Supabase·sync·알림 | `src/db/`, `src/lib/` |

### 9.2 의존성 규칙

```
Presentation → Application → Domain ← Infrastructure
                   └────────→ Infrastructure
규칙: 안쪽(Domain)은 바깥을 import하지 않음. Domain은 react/expo/supabase 의존 0.
```

### 9.3 이 기능의 레이어 배치

| 컴포넌트 | Layer | 위치 |
|----------|-------|------|
| DotMatrix / ProgressRing | Presentation | `src/components/tracker|progress/` |
| readingService (체크/조회) | Application | `src/services/reading.ts` |
| syncService | Application | `src/services/sync.ts` |
| progress/streak/recommend | Domain | `src/domain/*.ts` (순수) |
| BibleBook/ReadingLog 타입 | Domain | `src/types/*.ts` |
| sqlite 클라이언트·쿼리 | Infrastructure | `src/db/` |
| supabase 클라이언트 | Infrastructure | `src/lib/supabase.ts` |
| entitlement / adPolicy | Domain | `src/domain/entitlement.ts`·`adPolicy.ts` (순수) |
| premiumService / adService | Application | `src/services/premiumService.ts`·`adService.ts` |
| 스토어 결제·AdMob 어댑터 | Infrastructure | `lib/billing/storeBilling.ts`·`lib/ads/` |

---

## 10. 코딩 컨벤션 (Convention)

### 10.1 네이밍

| 대상 | 규칙 | 예시 |
|------|------|------|
| 컴포넌트 | PascalCase | `DotMatrix`, `ProgressRing` |
| 함수 | camelCase | `calcProgress()`, `toggleChapter()` |
| 상수 | UPPER_SNAKE_CASE | `TOTAL_CHAPTERS`, `DOT_RADIUS` |
| 타입/인터페이스 | PascalCase | `BibleBook`, `ReadingLog` |
| 컴포넌트 파일 | PascalCase.tsx | `DotMatrix.tsx` |
| 유틸/도메인 파일 | camelCase.ts / kebab | `progress.ts`, `reading.ts` |
| 폴더 | kebab-case | `features/tracker/` |

### 10.2 환경변수

| 변수 | 용도 | 범위 |
|------|------|------|
| `EXPO_PUBLIC_SUPABASE_URL` | BaaS 엔드포인트 | Client |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | 공개 키 | Client |
| `EAS_PROJECT_ID` | 빌드/배포 | Build |

### 10.3 이 기능의 컨벤션 적용

| 항목 | 적용 |
|------|------|
| 상태관리 | Zustand 스토어(feature별), 액션은 서비스 호출 |
| 불변성 | 항상 새 객체/배열 생성, 직접 mutation 금지 |
| 에러 처리 | `AppError`로 정규화, 오프라인 폴백 |
| 정적 데이터 | `src/data/`에 번들 (JSON import) |

---

## 11. 구현 가이드 (Implementation Guide)

### 11.1 파일 구조

```
bible-reading-tracker/
├── app/                         # Expo Router
│   ├── (auth)/sign-in | sign-up
│   ├── (onboarding)/translation | plan | reminder
│   ├── (tabs)/index(home) | tracker | stats | more
│   ├── tracker/[genre].tsx      # 장르별 점 매트릭스
│   ├── tracker/[book]/[chapter].tsx  # 절 드릴다운
│   └── _layout.tsx
├── src/
│   ├── components/  tracker/ progress/ streak/ achievement/ ui/
│   ├── features/    reading/ plan/ stats/ achievements/ auth/
│   ├── services/    reading.ts sync.ts auth.ts plan.ts
│   ├── stores/      reading.store.ts ui.store.ts
│   ├── domain/      progress.ts streak.ts recommend.ts dot-size.ts
│   ├── db/          schema.sql client.ts queries/
│   ├── lib/         supabase.ts sync/ notifications.ts errors.ts
│   ├── data/        verse-counts.json verse-length-steps.json (from /data/bible)
│   └── types/       bible.ts reading.ts
├── supabase/        migrations/ (schema §3.3 + RLS §7)
└── tests/
```

### 11.2 구현 순서

1. [ ] Expo 프로젝트 스캐폴딩(Router/TS/Zustand) + `/data/bible` JSON을 `src/data/`로 번들 + **정적 데이터 어댑터·무결성 검증 스크립트(§3.2.1) 먼저 통과**(C-1/C-2 블로커 해소)
2. [ ] Domain 순수 로직 + 단위 테스트 (progress/streak/recommend/dot-size/**cycle 회독·미션·depth**) — **TDD 먼저**
3. [ ] SQLite 스키마·쿼리(reading_log 멱등 업서트, soft-delete) + 테스트
4. [ ] Tracker 화면: DotMatrix/VerseGrid/ProgressRing (Figma 03/04/Hub 매핑)
5. [ ] Supabase 프로젝트·마이그레이션·RLS, auth(이메일/소셜)
6. [ ] syncService(push/pull/queue/Realtime) + 오프라인·충돌 테스트
7. [ ] 온보딩(번역본/계획/알림) + 알림(Expo Notifications)
8. [ ] 통계/배지/완독 모달, 다크모드·i18n
9. [ ] `/pdca analyze`로 Gap 검증 (목표 Match ≥ 90%)

---

## 부록. Plan과의 추적성 (Traceability)

| Plan FR | 설계 반영 위치 |
|---------|---------------|
| FR-01/02/03 장 체크·진행률·시각화 | §3.3 reading_log, §5.2 DotMatrix, §4.2 진행률 |
| FR-01c 역본별 읽음 기록 | §3.4a 역본 차원, `src/types/bible.ts`(BibleVersion), `src/db/schema.ts`(v2 마이그레이션·claimLegacyVersion), `src/db/readingRepo.ts`(ChapterRef), `supabase/migrations/0002_reading_log_version.sql` |
| FR-04/24 통독 목표(범위·기간)·맞춤 범위 | §3.6 goal 도메인, `src/domain/goal.ts`, 목표 설정 화면(`app/goal.tsx`) |
| FR-04a 읽기 순서 | §3.6a order 도메인, `src/domain/readingOrder.ts`, `components/ReadingOrderPicker.tsx` + `BookOrderList.tsx` (목표 화면·온보딩 공용) |
| FR-05 오늘 분량 | domain/recommend + 목표의 `chaptersPerDay` |
| FR-42 절/장 체크 단위·드래그 | §5.2 체크 단위 전환·드래그·시스템 제스처 충돌(`fitCols`·`dotsInRange`·범위 선택 모드), `src/domain/dotGrid.ts`, `setChapterUnitRead` |
| FR-22 메모·하이라이트 | §3.8 도메인 규칙, §3.8a 동기화, `src/domain/note.ts`, `src/db/noteRepo.ts` + `noteSyncRepo.ts`, `src/services/syncService.ts`, `supabase/migrations/0003_notes.sql` |
| FR-06 streak | §3.3 streak, domain/streak |
| FR-07 통계 | §4.2 RPC, Stats 화면 |
| FR-08 배지 | §3.3 achievement, BadgeShelf |
| FR-09 알림 | §11 notifications.ts |
| FR-10/11 인증 | §4.3 Auth |
| FR-12/13 동기화/오프라인 | §2.3 Sync, §3.4 SQLite, §8 테스트 |
| FR-14 다크/다국어 | §5.3, §11 |
| FR-15 백업/복원 | 계정 기반 Supabase 동기화로 충족(별도 export/import 화면 불요). 전체 재설치 시 로그인→pull로 복원 |
| FR-26 회독 누적 추적 | §3.3 reading_log.cycle + reading_cycle(역본별), §3.5 도메인 규칙, §3.4a 역본·회차 축 |
| FR-27 회독 미션 사다리 | §3.3 reading_mission, §3.5 미션/커스텀 규칙 |
| FR-28 누적 회독 시각화 | §5.2 회독 누적 렌더(depth→농도/링), §3.5 depthToInkStep, `mergeDepthMaps`(역본 합산) |
| FR-16~21 소셜(Phase 2) | §3.1·§7 전방호환 스키마/RLS |
| FR-54 첫 실행 진입 경로·전화번호 계정·마이페이지 | §3.7a 시작 화면/OTP/역본 배선, §4.3 인증 |

---

## 버전 이력 (Version History)

| 버전 | 날짜 | 변경 내용 | 작성자 |
|------|------|----------|--------|
| 0.1 | 2026-06-20 | 최초 설계 초안 — 오프라인 우선 아키텍처, Supabase 스키마+RLS, SQLite 미러, 동기화 전략, 점 매트릭스 컴포넌트 설계, Figma App 프레임 매핑, 테스트 계획, Plan 추적성 | jhkim8 |
| 0.2 | 2026-06-20 | design-validator 검토 반영 — C-1(verse-length-steps는 절별 데이터로 정정, 장 매트릭스 점크기는 verses[]에서 파생), C-2(order 정규키 통일+어댑터+무결성 검증, 시편 Psalm/Psalms 정규화), H-1(동기화 타이브레이커·read_at·dirty 보호), H-2(FR-15 추적성), H-3(Reader/FR-01a MVP 경계 명시), H-4(MVP 단일 KRV 절수, 번역본별은 Phase 2), M-1(reading_plan 시드), M-2(recommend 테스트케이스) | jhkim8 |
| 0.3 | 2026-06-20 | **회독(N독) 누적 컨셉 반영(Plan v1.0)** — reading_log에 cycle 차원 추가(멱등키=user+cycle+book+chapter), reading_cycle/reading_mission 테이블·RLS·SQLite 미러, §3.5 회독 도메인 규칙(현재/완독 회차·미션 사다리+커스텀·depth 시각화), §5.2 누적 농도/링 렌더, FR-26~28 추적성, 동기화 키/구현 순서 갱신 | jhkim8 |
| 0.4 | 2026-06-20 | Plan v2.0 커뮤니티 전환 범위노트 + 재검토 DM-6 반영 — progress_summary RPC를 current_cycle 기준으로 수정(2독+ 진행률 100% 초과 버그 방지), 진행률은 현재 회차 기준·전체 누적과 분리 명시. 커뮤니티 상세 설계는 *-community.design.md로 분리 | jhkim8 |
| 0.5 | 2026-06-20 | 데이터 정정 — `verse-counts.json` 시편 `name_en` 단수 "Psalm" → "Psalms"(정식 명칭)로 수정. 두 데이터셋 키가 정확 일치하게 되어 §3.2.1 정규화(Psalm→Psalms) 제거, 어댑터는 정확 일치만 허용 | jhkim8 |
| 0.6 | 2026-06-21 | PDCA Check(Gap 분석, Match 96%) 반영 — §2.3 타이브레이커 명확화(불리언 read는 read=true 우선으로 결정론적 수렴, id 사전순은 비불리언 전용, D-1), sync_queue는 멱등 엔티티 미사용·비멱등 작업용 예약(D-2). 분석 리포트 docs/03-analysis/bible-reading-tracker.analysis.md | jhkim8 |
| 1.26 | 2026-12-14 | **§5.9 신설 — 함께 읽는 그룹(FR-69·70·71)**. 남의 읽음 기록을 열지 않으려고 각자 제 요약만 올리는 구조, 기준선(`start_chapters`)을 박는 까닭, 리더보드를 이번 달로 세우는 까닭, RLS 재귀를 security definer로 끊는 까닭, 멤버 목록을 RPC 하나로 두는 까닭(PostgREST가 두 표를 엮지 못한다), 초대 코드 글자판에서 0·O·1·I·L을 빼는 까닭, 그룹 만들기 프리미엄을 앱에서만 막는 한계, Supabase 기본 권한 때문에 anon에서 EXECUTE를 따로 거둬야 하는 것(0010)을 적었다 | jhkim8 |
| 1.25 | 2026-12-14 | **§5.8 신설 — 앱 전체의 두 말(FR-68)**. 처음 켤 때만 기기의 말을 따르는 까닭, 한국어가 아니면 영어인 까닭, Intl을 감싸는 까닭, 말 이름을 그 말로 적는 까닭, 시각·요일·날짜를 도메인에서 적는 까닭, 결제 실패를 열쇠로 던져 가게가 준 글자는 그대로 지나가게 한 구조를 적었다 | jhkim8 |
| 1.24 | 2026-12-14 | **배지 백 개를 두 말로**. 이름·설명을 도메인에서 ko/en 쌍(`BadgeText`)으로 들고 다니는 까닭(문턱과 이름이 멀어지지 않게)과, 영어 이름 중복 금지·단복수 구분을 §5.7에 더했다. 배지 화면의 말은 i18n 사전으로 옮겼다. `lib/i18n`은 스토어를 통해 네이티브 모듈을 끌어와 jest에서 실을 수 없어, 사전 두 벌의 열쇠 일치는 테스트 대신 도메인 쪽(한글 잔류·중복·단복수 4건)에서 막는다 | jhkim8 |
| 1.23 | 2026-12-14 | **§5.7 신설 — 배지 백 개와 리포트의 해(FR-66·FR-67)**. 열 계열의 문턱 표와, 계열로 묶어 보여 주는 까닭, 완독 판정을 역본·회차 너머로 보는 까닭, 날짜 성격 다섯을 읽은 날 목록 하나에서 뽑는 구조(정렬해서 본다), 한 번에 여럿이 열릴 때 목록 뒤쪽을 알리는 규칙을 적었다. 연말 리포트는 앱이 없던 해를 고를 수 없다 — 기록 없는 해를 "읽지 않은 해"로 보여 주지 않는다 | jhkim8 |
| 1.22 | 2026-12-14 | **§5.5 신설 — 본문에서의 손짓 셋을 스크롤과 가르는 규칙(FR-62·64·65)**. 끝에서 두 번 올려야 넘어가는 이유(마지막 절을 읽을 틈)와 1.5초 시간 창, 절을 끄는 자리는 `onLayout`이 재어 주고 도메인은 "이 위치의 절"만 답하는 구조(여백은 가장 가까운 절 — 끊기면 범위가 빈다), 고른 범위를 state와 ref 양쪽에 두는 까닭. 메모가 절에 붙으면서 `chapter_note.verse`(0=장 전체)와 로컬 v4 표 재생성·id 재작성, 서버 0008 기본 키 변경, `reassignUser` id 식 누락 수정까지 적었다 | jhkim8 |
| 1.20 | 2026-12-14 | **§5.6 신설 — 결제 없이 준 프리미엄(FR-63)**. 서버에만 쓰기가 있는 까닭(앱이 스스로에게 주면 권한이 아니다), 구매가 부여를 이기는 규칙과 `plan: null`로 증정임을 알아보는 방법, 조회 실패 시 스토어 권한을 그대로 두는 이유, 부여를 캐시하지 않는 이유를 적었다 | jhkim8 |
| 1.16 | 2026-12-14 | **§3.7b 개정 — 기기 자리를 종류별로**. 휴대폰 1대 + 태블릿 1대로 바꾸고 그 이유(폰+패드는 정상, 휴대폰 두 대가 막을 쪽)를 적었다. 종류 판정은 네이티브 모듈 없이 iOS `Platform.isPad` / 안드로이드 600dp이고 모르는 플랫폼은 엄한 쪽으로 센다. 서버는 `brt_device`(user_id, kind) 행 + 2인자 RPC(0006). 막지 못하는 것에 "두 사람이 자리를 나눠 쓰기"를 더했다 | jhkim8 |
| 1.15 | 2026-12-14 | **§3.7b 신설 — 한 계정 한 기기(Plan FR-56)**. 마지막 로그인 기기가 이기는 규칙과 그 이유(기기 교체·분실이 저절로 풀린다), 조각별 자리 표, 실패를 열어 두는 세 가지 경우(RPC 없음·통신 실패·식별 실패), 그리고 이 제한이 막지 못하는 것 네 가지(구독 공유·게스트·즉시 차단·재설치)를 적었다 | jhkim8 |
| 1.14 | 2026-12-13 | **Expo Go에서 네이티브 모듈이 없을 때 빨간 화면이 뜨던 원인을 §3.9a에 기록**. 늦게 불러오고 try/catch로 감싸는 것으로는 막지 못한다 — Metro가 모듈 수준 예외를 치명 오류로 먼저 보고하고 호출부에는 undefined를 돌려준다. **있는지 먼저 묻고 그때만 require**하는 규칙(`gateLoad`)과 기능별 프로브 표를 넣었다 | jhkim8 |
| 1.13 | 2026-12-13 | **시작 화면 낙하를 글자 단위로(§3.7a 애니메이션 표 개정)**. 열 개만 한둘씩 떨어뜨리고 나머지는 세 겹으로 번지게 했다 — 300개를 하나씩은 30초가 넘고, y 위치 시차는 뭉텅이로 보였다. 박자를 `src/domain/fallingArt.ts`로 빼고 `GAP_MS > FALL_MS / 2`(동시 비행 ≤ 2)를 테스트로 묶었다. 전체 2.5초 → 3.2초, 제목도 같은 시각에 1.4초 번짐, 동작 줄이기 질문은 `lib/useReduceMotion.ts`로 모음 | jhkim8 |
| 1.12 | 2026-12-08 | **§3.7a 신설 — 첫 실행 진입 경로·전화번호 계정·유료 역본 배선(Plan FR-54·FR-50)**. 시작 화면 애니메이션은 한 시계 + 글자별 보간 + 네이티브 드라이버이고 끝난 모습이 예전 정적 아트와 같다(동작 줄이기면 완성 프레임), 버튼은 자리를 비워 둔 채 투명도만 올린다. 전화번호 OTP를 기본 경로로 두고 임의 이메일은 넣지 않는다, 번호는 E.164로 정규화하고 확인은 보낸 번호로 한다, 세 로그인 길이 `adoptSession` 한 곳으로 모인다. 유료 역본은 카탈로그의 `blocked`로 판매를 막고 보유 판정은 프리미엄과 같은 캐시를 쓴다. §4.3에 전화번호 행 추가 | jhkim8 |
| 1.11 | 2026-12-08 | **§3.8a 신설 — 메모·하이라이트 서버 동기화(G-1 해소)**. 세 엔티티가 한 틀(`Syncable`)로 돌고 커서는 엔티티마다 따로, 동률이면 내용이 있는 쪽 우선, soft-delete 전파, pull한 본문 재검증, 하이라이트 색은 TEXT로 보관(팔레트는 화면 앞에서만), `reassignUser`가 메모 2표를 옮기고 행 id를 재생성(로그아웃 후 재기록 시 PRIMARY KEY 위반 버그 수정). 로그인 게이트는 미결(5.1.1(v)) | jhkim8 |
| 1.10 | 2026-12-08 | **§3.8 신설 — 메모·하이라이트·연말 리포트·위젯 도메인 규칙(FR-22·FR-25)**. 메모·하이라이트를 역본·회차와 무관하게 둔 근거, 지운 메모의 본문 비우기, 로컬 스키마 v3(새 표만), 연말 리포트의 날짜 왕복 검증과 역본 합산, 위젯 격리 런타임 제약(숫자는 도메인·글자는 앱) ·홈 화면과 같은 숫자·reload 아끼기·만료 시 비우기, 네이티브 모듈 늦은 로딩. 미결 3건(번들 식별자 미정, 메모 동기화 없음, 실기기 미검증) | jhkim8 |
| 1.9 | 2026-12-08 | **수익화 리뷰 반영(§3.7)** — 빈 스토어 응답 3일 유예(환불과 일시 로그아웃을 구분할 수 없으므로 캐시 유지), 구매 결과·재조회 병합(안드로이드 승인 직후 조회 공백), 안드로이드 유효 기간 7일→**30일**, 만료를 적을 수 없는 구독은 보고하지 않음, `subscriptionExpiry` 도메인 분리, SDK가 버리는 광고 설정 키 제거, **ATT 요청 철회**(`expo-tracking-transparency` 제거), 운영 빌드에 광고 단위 ID 없으면 광고 미노출, Apple 3.1.2 구매 지점 고지 | jhkim8 |
| 1.8 | 2026-12-08 | **수익화 설계 신설(§3.7)** — 광고·결제를 순수 도메인(`entitlement`·`adPolicy`) + 포트(`BillingApi`·`KeyValueStore`) + 어댑터(`lib/billing`·`lib/ads`)로 분리. 권한 판정 규칙(평생 우선, 만료 불명 구독은 무효, 모르는 상품 무시, 시계 불명 시 만료 판정 건너뛰기), 오프라인 우선 캐시와 안드로이드 7일 유예, 전면광고 상한·쿨다운의 확인·기록 원자성, 절 단위·맞춤 계획의 유료 전환(저장값을 덮지 않고 판정만 덮음), FR-48 광고 안전 설정을 기록. 레이어 배치 표에 수익화 3행 추가 | jhkim8 |
| 1.7 | 2026-12-08 | **드래그와 시스템 뒤로가기 제스처 충돌 해소(§5.2)** — 점 격자의 열 수를 화면 폭에서 계산해 양옆에 제스처 띠(40pt)를 남기고(`fitCols`, 393→9열·360→8열·320→7열, 최대 10·최소 5), 절 격자 화면의 iOS 스와이프 백을 끄고(`gestureEnabled: false`), 끌지 않는 길로 범위 선택 모드를 추가(`dotsInRange`, 시작 탭 → 끝 탭, 의도는 시작 점에서, 같은 점 다시 누르면 취소, 모드 중 드래그 정지). 라벨은 `useDotGridWidth()`로 점과 같은 선에 맞춤 | jhkim8 |
| 1.6 | 2026-12-07 | **FR-01c 역본별 읽음 기록 설계(§3.4a)** — 역본을 자연 키에 넣고(reading_log·verse_log·reading_cycle), 역본별인 것(체크·진행률·추천·회차)과 합산하는 것(streak·누적 완독 횟수·누적 깊이)을 표로 고정. 로컬 스키마 버전을 `PRAGMA user_version`으로 관리(v2)하고 역본 없던 기록은 `claimLegacyVersion`이 선택 역본으로 확정. 조회 좌표를 `ChapterRef`/`CycleRef` 객체로 받아 역본 누락을 컴파일에서 막음. §4.2 RPC에 역본 인자 추가(left join + `coalesce`로 회차 행 없는 역본도 셈). 서버도 옛 행의 역본을 추측하지 않고 로컬과 같은 미정 표시(`''`)를 쓰며, 모르는 역본 행은 pull에서 건너뛴다. 배지·완독 축하·미션 목표는 합산 기준으로 통일(`unionKeys`), dirty push는 200행씩 나눠 보냄. §3.6a의 낡은 `setReadingOrder` 서술을 `setGoal` 단일 쓰기로 정정 | jhkim8 |
| 1.3 | 2026-12-07 | **통독 목표 + 체크 단위 + 드래그 설계 반영**(code-reviewer 지적 반영: 드래그는 절대 좌표 측정 대신 눌린 셀 + 상대 이동량, 보간, 종료 시 1회 집계) — §3.6 goal 도메인(범위 3종·기간·진도 공식·0.9.x 죽은 설정 마이그레이션), §5.2 체크 단위(절/장) 전환과 장 단위 체크의 트랜잭션·soft-delete 규약, 드래그 체크·해제 규칙(의도 고정·세로는 스크롤 양보·시작마다 좌표 재측정), 추적성에 FR-04/04a/05/24/42 정정. 참고: 1.0~1.2는 이력 행이 누락된 채 frontmatter만 올라가 있었다 | jhkim8 |
| 1.5 | 2026-12-07 | FR-04a 읽기 순서 설계 추가(§3.6a) — 성경순·신약 먼저·장르별 + 사용자 지정 4가지와 `readingSequence`(전체 정경으로 차례를 세운 뒤 고른 권만 남김), `settings.order`/`customOrder` 타입 좁힘·검역, 목표 화면·온보딩 공용 선택 UI(위·아래·맨 위 버튼 재배열, 자리 옮기기는 `swapBookOrders`/`moveBookOrderToFront` 순수 함수) | jhkim8 |
| 1.4 | 2026-12-07 | 드래그 성능 설계 보강 — 장 단위 체크의 절 행 쓰기를 100행씩 한 문장으로(`setVersesRead`), 트래커 재렌더 범위를 책 한 줄로 좁힘(`BookDotRow` + `React.memo`, 책별 읽음 마스크) | jhkim8 |
