---
template: analysis
feature: bible-reading-tracker
date: 2026-12-07
phase: check
author: gap-detector
---

# Bible Reading Tracker — 설계-구현 Gap 분석 (PDCA Check)

> **대상**: Plan `docs/01-plan/features/bible-reading-tracker.plan.md` (v2.5) · 설계 `docs/02-design/features/bible-reading-tracker.design.md` (v1.5) ↔ 구현 `app/` `components/` `lib/` `src/`
> **기준 커밋**: `bf7d7ae` (FR-04a 읽기 순서까지)
> **테스트**: 20 스위트 / 266 테스트 통과, `tsc --noEmit`(앱·테스트 설정 모두) 클린
> **직전 분석(2026-06-20)의 "30%"는 현재와 맞지 않는다** — 그 이후 FR-01a(본문 번들)·FR-04·FR-24·FR-04a·FR-42·FR-09가 실제로 들어왔다.

## 요약

| 지표 | 값 |
|------|----|
| **Match Rate (가중)** | **69%** (임계 90% 미달) |
| 설계대로 구현 | 9 / 21 FR |
| 부분 구현 | 11 / 21 FR |
| 미구현 | 1 / 21 FR (FR-11 소셜 로그인) |
| High 갭 | 3 (G-1 ~ G-3) |
| Medium 갭 | 6 (G-4 ~ G-9) |
| Low 갭 | 7 (G-10 ~ G-16) |

**분모(21)**: 설계 v1.5 「부록. Plan과의 추적성」의 행을 개별 FR로 펼친 것 — FR-01, 02, 03, 04, 24, 04a, 05, 42, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 26, 27, 28. 마지막 행 `FR-16~21 소셜(Phase 2)`는 설계가 별도 문서로 미룬 전방호환 스키마뿐이라 제외했다(design.md:44). Phase 2/3로 단계가 매겨진 FR도 제외했다.

| 산식 | 값 |
|------|----|
| 엄격 (Full만) | 9/21 = 42.9% |
| **가중 (Partial = 0.5)** | (9 + 5.5)/21 = **69.0%** |
| 관대 (Full+Partial) | 20/21 = 95.2% |

가중값을 대표 수치로 쓴다. "부분"의 내용이 대부분 **화면 표시 누락**이지 도메인 결함이 아니므로 엄격 산식은 실제보다 비관적이고, 관대 산식은 설계가 약속한 동작을 덮지 못한다.

## 1. FR별 판정

| FR | 설계 위치 | 구현 근거 | 판정 |
|----|-----------|-----------|------|
| FR-01 장 체크·해제 | §3.3 reading_log, §5.2 | `src/db/readingRepo.ts:36-65` 멱등 UPSERT, soft-delete | Full |
| FR-01a 본문 읽기 | 추적성 표에 없음 | `src/data/bible/{krv,web}/`, `lib/bibleText.ts`, `app/reader/[order]/[chapter].tsx` | Full (설계 문구가 낡음) |
| FR-02 진행률 | §4.2 | `src/domain/progress.ts:28,54`; 화면은 OT/NT만 | **Partial** — 책별 % 미표시 |
| FR-03 시각화 | §5.2 | `components/ProgressRing.tsx`, `app/overview.tsx:24-62` | **Partial** — 책별 진행 바 미사용 |
| FR-04 목표(범위·기간) | §3.6 | `src/domain/goal.ts:35-202`, `app/goal.tsx` | Full |
| FR-24 맞춤 범위 | §3.6 | `app/goal.tsx` 권 선택 모달, `src/domain/goal.ts:65-77` | Full |
| FR-04a 읽기 순서 | §3.6a | `src/domain/readingOrder.ts`, `ReadingOrderPicker`/`BookOrderList`, `app/(tabs)/index.tsx:62-74` | Full |
| FR-05 오늘 분량 | §8.2 | `src/domain/recommend.ts:19-43` + `chaptersPerDay` | **Partial** — ahead 규칙 없음, 상한 10이 화면 하드코딩 |
| FR-42 절/장 단위 + 드래그 | §5.2 | `app/(tabs)/tracker.tsx:51-71`, `readingRepo.ts:244-265`, `DotMatrix.tsx` + `dotGrid.ts` | Full (로컬) |
| FR-06 streak | §3.3 (current + **longest**) | `src/domain/streak.ts:14` current만 | **Partial** — longest 없음 |
| FR-07 통계 | §4.2, Stats 화면 | `app/stats.tsx:25-60` 완독 책 수만 | **Partial** |
| FR-08 배지 | §3.3 achievement | `src/domain/achievements.ts:9-50` 12종, `app/badges.tsx` | **Partial** — 획득 연출 없음 |
| FR-09 알림 | §11 | `lib/notifications.ts:61-234`, `src/domain/reminder.ts` | Full |
| FR-10 이메일 인증 | §4.3 | `lib/auth.ts:11-24`, `app/auth.tsx` | Full |
| FR-11 소셜 로그인 | §4.3 | **없음** (패키지도 없음) | **미구현** |
| FR-12 멀티기기 동기화 | §2.3, §3.4 | `src/services/syncService.ts:75-85` — reading_log 1종만 | **Partial — G-1** |
| FR-13 오프라인·충돌 | §2.3 | `readingRepo.ts:395-441` dirty 보호 + LWW | Full (reading_log 범위) |
| FR-14 다크·다국어 | §5.3 | i18n ko/en; **다크 모드 전무** | **Partial** |
| FR-15 백업·복원 | 계정 동기화로 충족 | `readingRepo.ts:349-354` reassignUser | **Partial** — 절 기록 복원 불가 (G-1) |
| FR-26 회독 누적 | §3.3, §3.5 | `src/domain/cycle.ts:26-60` | Full |
| FR-27 미션 사다리·커스텀 | §3.5 | `app/mission.tsx` 사다리만 | **Partial** — 커스텀 입력 없음 |
| FR-28 누적 시각화 | §5.2 depth→농도 | `app/book/[order]/index.tsx:45`만 | **Partial** — 트래커·개요는 이진 |

## 2. 갭 목록

### High

**G-1. `verse_log`가 동기화되지 않아, pull한 장 읽음이 지워지고 그 해제가 서버로 올라간다**

`RemoteApi`(`src/services/remote.ts:6-11`)에는 `push/pullReadingLogs`만 있고 `sync()`(`syncService.ts:75-85`)도 reading_log만 다룬다. 그런데 `init()`은 `sync()` 직후 `reconcileChapters()`를 돌리고(`lib/store/readingStore.ts:250-252`), 이 함수는 절이 덜 찬 장을 `read=false`로 되돌린다(`:292-309`). `setChapterRead`는 **항상 `dirty = 1`**로 쓰므로(`readingRepo.ts:38,44`) 그 해제가 다음 `pushDirty`에 서버로 전파된다.

따라서 새 기기나 재설치 후 로그인하면 서버에서 받아온 장 읽음이 전부 지워지고, 지워진 상태가 원래 기기에까지 되돌아간다. FR-12·FR-13·FR-15가 실질적으로 깨진다. 단일 기기 사용자는 영향이 없다(로컬 `verse_log`가 그대로이므로).

맞추는 방법: (a) `RemoteApi`에 `push/pullVerseLogs`를 더해 `sync()`에 끼운다(설계 §2.3의 dirty 기반 패턴 그대로), 또는 (b) 서버에 절 기록이 없는 사용자에 대해 `reconcileChapters`를 건너뛰는 가드. 설계 §3.4에도 `verse_log`가 없으므로 테이블과 동기화 규칙을 설계에 함께 추가해야 한다.

**G-2. 설계 §3.3/§3.4가 약속한 테이블 중 절반이 없다**

Postgres에 `reading_plan`/`user_plan`이 없고, 로컬 SQLite에 `streak`/`achievement`/`reading_mission`/`user_plan`이 없다(`src/db/schema.ts` 전체). 서버에만 있는 `brt_streak`/`brt_achievement`/`brt_reading_mission`은 쓰는 코드가 없다. streak·배지는 매번 `reading_log`에서 재계산한다(`readingStore.ts:125-175`).

맞추는 방법: `reading_plan`/`user_plan`은 FR-04 목표 모델로 대체됐으므로 **설계에서 삭제**. streak/achievement/mission은 영속화를 구현하거나 "파생값이므로 저장하지 않는다"는 결정을 설계에 명시.

**G-3. FR-11 소셜 로그인 미구현 + `expo-secure-store` 미사용**

설계 §4.3·§7은 Apple/Google `signInWithIdToken`과 SecureStore 토큰 저장을 명시하고 §7은 체크박스를 `[x]`로 표시했으나, 세션은 `AsyncStorage`에 들어간다(`lib/supabase.ts:20-24`). 보안 NFR "인증 토큰 안전 저장"에 직결되므로 체크박스를 되돌리고 어댑터를 교체해야 한다.

### Medium

- **G-4. 누적 깊이가 메인 트래커에 적용되지 않음** — 설계 §5.2는 "점 채움은 이진이 아니라 누적 깊이"라고 단정하지만 트래커(`BookDotRow.tsx:37`)·개요(`overview.tsx:28`)는 `'1'/'0'` 이진이다. `depthToInkStep`은 책 상세에서만 쓰인다. → 트래커에 depth를 넘기거나, 설계를 "책 상세에서만 누적 표현"으로 정정.
- **G-5. 설계 §3.6의 진도 공식이 코드와 다름** — 설계는 `expectedByToday = round(총 장 × elapsedDays / days)`와 부호 있는 `behind`. 코드는 `expectedSoFar`가 **오늘을 제외**하고(`goal.ts:186`) `behind = Math.max(0, …)`로 부호를 버린다(`:198`). 코드 주석(`:144-148`)에 "목표 세운 날 바로 뒤처짐으로 보이면 안 된다"는 근거가 있어 **코드가 옳고 설계가 낡았다**.
- **G-6. 책별 통계·진행 바 누락** — `bookProgress()`는 있으나 완독 책 수 집계에만 쓰인다. 설계 §5.1·§5.2의 "Tracker Hub" 화면 자체가 없다(죽은 설계).
- **G-7. 다크 모드 전무** — `app.json`은 `userInterfaceStyle: "automatic"`인데 JS가 반응하지 않고 색은 파일별 하드코딩 hex다. 테마 토큰 레이어 없이는 구현 불가 → 범위 재결정 필요.
- **G-8. FR-27 커스텀 미션 미구현** — `app/mission.tsx`에 입력이 없고, `nextMission(completed, customTargets)`(`cycle.ts:67`)은 테스트에서만 호출되는 죽은 코드다. plan §5.1의 배지 "평생 통독러"도 따라서 달성 불가.
- **G-9. Presentation → Infrastructure 직접 import** — `app/book/[order]/[chapter].tsx:7,11`과 `app/reader/[order]/[chapter].tsx:11`이 화면에서 `getDriver()`·`readingRepo`를 직접 호출한다. 설계 §9.2 의존성 규칙과 §1.2 "UI는 DB를 모른다"에 위반.

### Low

- **G-10.** 설계 §4.1의 `onConflict`에 `cycle`이 빠짐 — 코드가 옳다(`lib/remote/supabaseRemote.ts:53`). 설계 오타.
- **G-11.** 테이블 `brt_` 접두사가 설계에 없음 — 구현은 전부 `brt_*`. 설계 정정 필요.
- **G-12.** Realtime 미구현 — 설계 §2.3·§4.1이 명시하지만 `.channel(` 0건. 동기화는 init/쓰기 후/수동 버튼 트리거뿐. → Phase 2로 강등 표기 또는 구현.
- **G-13.** 설계 §11.1 파일 구조가 실제와 다름 — `src/components/`·`src/stores/`·`src/features/`·`src/db/queries/`는 없고, 실제는 루트 `components/`·`lib/`, 스토어는 `lib/store/`, 스키마는 `src/db/schema.ts`(TS 문자열).
- **G-14.** 트래커 장르 섹션에서 사도행전이 구약 역사서 뒤에 붙는다(`tracker.tsx:10-13`의 GENRES가 최초 등장 순서). plan §4.3은 신약 역사서를 분리한다. **반면 설계 §3.6a 읽기 순서의 장르 차례는 코드와 정확히 일치한다.**
- **G-15.** 공유 연출 스텁 — `app/completed.tsx:94`가 "다음 업데이트" Alert, `app/badge.tsx:28`의 "이 순간 공유"는 모달만 닫는다.
- **G-16.** i18n 미적용 화면 약 11개 — badges/badge/completed/share/mission/reminder/qt/challenges/leaderboard/community/book 상세가 한국어 하드코딩. `ProgressRing.tsx:40`의 "장"도 하드코딩. FR-14의 영어 UI가 부분적으로만 성립.

### 설계에 없는 구현 (문서화 안 됨)

| 항목 | 위치 |
|------|------|
| `verse_log` / `brt_verse_log` 테이블 | `src/db/schema.ts:25` — 설계 §3.3은 "reading_log에 `verse int null` 컬럼 추가"라고 적었으나 별도 테이블로 구현 |
| `verse_cache` 테이블 | `src/db/schema.ts:66` |
| `reconcileChapters` 불변식("장 읽음 ⇒ 절 전부 읽음") | `readingStore.ts:292-309` — 설계 어디에도 없는데 데이터 동작을 지배하는 핵심 규칙이고 G-1의 원인 |
| 게스트 → 계정 이관 충돌 정책(`UPDATE OR IGNORE` = toUser 우선) | `readingRepo.ts:349-354` |
| `settings.missionTarget`/`checkUnit`/`verseCacheVersion` | `lib/settings.ts` — AsyncStorage 전용, 동기화 안 됨 |
| 커뮤니티/챌린지/리더보드 "미리보기" 샘플 화면 | `app/(tabs)/community.tsx`, `app/challenges.tsx`, `app/leaderboard.tsx` — 하드코딩 샘플 |
| 수익화(FR-47~53) | 코드 0건이고 설계에 대응 섹션 자체가 없음 (plan §9만 존재) |

### 구현에 없는 설계 (죽은 설계)

`reading_plan`/`user_plan` 테이블과 `src/data/plans/` · Tracker Hub 화면(§5.1·§5.2) · `StreakCalendar`(§5.2) · `BadgeShelf` 컴포넌트 · `src/features/`·`src/stores/`(§9.1·§11.1) · Realtime(§2.3·§4.1) · `expo-secure-store`(§4.3·§7) · 소셜 로그인(§4.3). `progress_summary` RPC는 서버에만 있고 클라이언트가 호출하지 않지만 §4.2가 "선택"이라 허용 범위다. `sync_queue`는 테이블이 있으나 설계 §2.3 D-2대로 의도적 미사용이므로 **갭이 아니다**.

## 3. 어느 쪽을 고쳐야 하는가

### 문서를 고쳐야 하는 것 (코드가 옳거나 의도적으로 바뀜)

1. **plan §3.1 상태 표기** — Pending으로 적힌 FR-01·02·03·05·06·07·08·10·12·13·14·26·27·28이 실제로는 전체 또는 상당 부분 동작한다. v2.5가 FR-04a만 갱신하고 나머지를 손대지 않았다. (반대로 **Done인데 틀린 표기는 없다** — FR-01a/04/04a/24/42/09는 모두 구현을 확인했다.)
2. design §3.6 진도 공식 (G-5)
3. design §4.1 `onConflict` (G-10)
4. design §3.3/§4.2 `brt_` 접두사 (G-11)
5. design §3.3의 "FR-01a는 라이선스 블로커" 주석 — 이미 번들 완료
6. design §3.3의 "절 체크는 reading_log에 `verse` 컬럼 추가" → 실제는 별도 `verse_log`
7. design §7 체크박스 `[x] expo-secure-store` → `[ ]`
8. design §3.3의 `reading_plan`/`user_plan`, §5.1·§5.2 Tracker Hub·StreakCalendar → 삭제 또는 Phase 표기
9. design §11.1 파일 구조 (G-13)
10. design §2.3/§4.1 Realtime → Phase 2 강등

### 코드를 고쳐야 하는 것 (설계가 옳음)

1. **G-1 `verse_log` 동기화 + `reconcileChapters`의 데이터 소실** — 최우선
2. G-3 SecureStore 토큰 저장
3. G-4 트래커 점 채움을 누적 depth로
4. G-9 화면의 `getDriver()`·`readingRepo` 직접 호출 제거
5. G-6 책별 통계·진행 바
6. G-8 커스텀 미션 목표
7. G-2 streak `longest`
8. 하루 분량 상한 10을 화면(`index.tsx:60`)에서 `goal.ts`로 이동 (설계 §6.2는 도메인 규칙으로 규정)

### 범위 재결정이 필요한 것

FR-11 소셜 로그인, FR-14 다크 모드, FR-47~53 수익화 — 전부 MVP/High로 적혀 있으나 코드 0건이다. 문서도 코드도 "틀렸다"고 할 수 없고 제품 결정이 필요하다.

## 4. 테스트 커버리지 공백

`jest.config.js:3-5`가 `testEnvironment: 'node'`, `roots: ['src','lib']`, `testMatch: ['**/*.test.ts']`이므로 **`app/`·`components/`는 설정상 수집되지 않고** `.tsx`는 매칭되지 않는다. `@testing-library/react-native`·`jest-expo`·`react-test-renderer` 모두 미설치다.

설계 §8.1/§8.2가 명시한 케이스 중 비어 있는 것:

| 설계 약속 | 상태 |
|-----------|------|
| §8.1 DotMatrix/ProgressRing 렌더·탭 (RN Testing Library) | 없음 — 도구 미설치 + config 배제. FR-42는 `dotGrid.test.ts`로 순수 함수만 덮이고 PanResponder 배선은 미검증 |
| §8.2 오프라인 → 재연결 시 dirty 0 | 부분 — reading_log만. **`verse_log` 경로는 테스트 자체가 없어 G-1이 잡히지 않았다** |
| §8.2 streak longest 유지 | 없음 (구현 자체가 없음) |
| §8.2 recommend ahead 시 가벼운 분량 / 일일 상한 | 없음 / 상한은 화면 코드라 테스트 불가 |
| §8.2 시편 150장 wrap·60fps | 없음 — 성능·레이아웃 검증 수단 없음. `BookDotRow` + `React.memo`의 재렌더 축소(설계 v1.4의 핵심 주장)도 미검증 |
| §8.2 장 체크 시 진행률·streak 즉시 갱신 | 없음 — 스토어 `afterChapterWrite`에 테스트 없음 |
| `reconcileChapters` 불변식 | 없음 — 문서화도 테스트도 없는데 pull한 데이터를 지울 수 있다 |

잘 덮인 곳: 정적 데이터 무결성 18건(§3.2.1 ①~⑥), 멱등 업서트·soft-delete, 장 단위 체크 트랜잭션, dirty 보호·LWW 타이브레이커, 게스트 이관, 목표·읽기 순서·회독·배지·점 크기·장 완독·알림 도메인 전부.

**권고**: 컴포넌트 테스트 도구 도입이 1순위는 아니다. **G-1을 `syncService.test.ts`에 "절 기록 없는 기기에서 pull 후 reconcile" 실패 테스트로 재현하는 것**이 비용 대비 효과가 가장 크다 — 순수 node 환경에서 가능하고 가장 비싼 버그를 잡는다.

## 5. 분석 방법과 한계

- 모든 판정은 파일을 직접 읽어 확인했고, 실행·런타임 검증은 하지 않았다.
- G-1은 `remote.ts` → `syncService.sync()` → `readingStore.init():250-252` → `reconcileChapters():292-309` → `setChapterRead`의 `dirty = 1`까지 코드 경로를 재확인했다. 다만 **2기기 실제 재현은 하지 않았다** — 재현 테스트로 확정할 것을 권한다.
- FR-08 "획득 애니메이션" 부재는 리포지토리 전수 grep(confetti/reanimated/lottie 0건)에 근거한다.
- Phase 2/3 FR(16~21, 29~41, 43~46 등)은 추적성 표 분모에서 제외했으므로 Match Rate에 영향이 없다.

## 다음 단계

Match Rate 69% < 90%이므로 PDCA **Act** 단계가 필요하다. 권고 순서:

1. G-1 재현 테스트 작성 → `verse_log` 동기화 구현 (데이터 소실 차단)
2. "문서가 틀린 항목" 10건을 plan v2.6 / design v1.6에 반영 — 특히 plan §3.1 상태 표기
3. G-3 → G-4 → G-9 순으로 코드 수정
4. FR-11 / FR-14 / FR-47~53 범위 재결정 (제품 결정)
