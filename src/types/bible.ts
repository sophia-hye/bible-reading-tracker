// Domain types — pure, no external dependencies (Clean Architecture: Domain layer)

export type Testament = 'OT' | 'NT';

/** 점 크기 단계: 0=소, 1=중, 2=대 → 렌더에서 {r0,r1,r2} 반지름으로 매핑 */
export type SizeStep = 0 | 1 | 2;

/** 성경 한 권의 정적 메타데이터 (정규 키 = order 1..66) */
export interface BibleBook {
  order: number; // 1..66
  abbr: string; // "Gen"
  nameEn: string; // "Genesis"
  nameKo: string; // "창세기"
  testament: Testament;
  genre: string; // 오경/역사서/.../복음서/...
  chapterCount: number; // 50
  totalVerses: number; // 1533
  verses: number[]; // 장별 절 수, length === chapterCount
}

/**
 * 역본 식별자 — 읽음 기록의 한 차원이다.
 * 개역한글을 읽은 것과 WEB을 읽은 것은 서로 다른 읽음이므로, 장·절 기록은 역본별로 따로 쌓인다.
 * 유료 역본(FR-50)이 붙으면 이 유니온에 더한다 (DB는 TEXT라 마이그레이션이 필요 없다).
 */
export type BibleVersion = 'KRV' | 'WEB';

export const BIBLE_VERSIONS: readonly BibleVersion[] = ['KRV', 'WEB'];

export function isBibleVersion(value: unknown): value is BibleVersion {
  return value === 'KRV' || value === 'WEB';
}

/** 한 장(chapter)의 읽음 기록 — 회독(cycle) 차원 포함 */
export interface ReadingLogEntry {
  bookOrder: number; // 1..66
  chapter: number; // 1-based
  cycle: number; // 회독 회차, 1-based
  read: boolean;
}

export const TOTAL_BOOKS = 66;
export const TOTAL_CHAPTERS = 1189;
/**
 * 번들 역본(개역한글·WEB) 기준 장 완독 절 수 합.
 * scripts/build-bible-text.mjs 가 verse-counts.json과 함께 이 값을 다시 쓴다 — 손으로 고치지 말 것.
 * validateBibleData가 이 상수와 책별 합계를 대조하므로, 둘이 어긋나면 테스트에서 걸린다.
 */
export const TOTAL_VERSES = 31094;
/** 구약 = order 1..39, 신약 = order 40..66 */
export const LAST_OT_ORDER = 39;
