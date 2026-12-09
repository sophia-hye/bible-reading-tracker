#!/usr/bin/env node
// 번들 본문 생성기 — bolls.life 공개 데이터셋에서 개역한글(KRV)·World English Bible(WEB)을
// 받아 정규화하고 src/data/bible/ 아래 책별 JSON + 지연 require 색인으로 떨어뜨린다.
// 파생 데이터(verse-counts.json, verse-length-steps.json, TOTAL_VERSES)도 같은 실행에서 맞춘다.
//
// 실행: npm run build:bible [-- --krv <path>] [--web <path>] [--keep-temp] [--accept-sha]
//   경로를 주지 않으면 원격에서 내려받는다.
//   --accept-sha : 원본이 바뀌어 SHA-256 고정값과 다를 때 의도적으로 받아들인다(새 값을 출력).
//
// 설계상 중요한 두 가지
//  1) 모든 계산이 끝난 뒤에야 디스크를 건드린다. 중간에 실패하면 기존 번들은 그대로 남는다.
//  2) 파생 데이터는 이번 실행에서 계산한 절 수를 쓴다. 한 번 돌리면 수렴한다(멱등).
//
// 라이선스 근거
//  - KRV(성경전서 개역한글판): 저작재산권 2011-12-31 만료. 인격저작권(동일성유지권·성명표시권)은
//    존속하므로 본문을 임의로 고치지 않고, 앱에 출처를 표기한다.
//  - WEB(World English Bible): 퍼블릭 도메인.
//
// 원처 검증 메모 (2026-12-07)
//  - bolls.life KRV와 eunheeroh/bible krv_bible.json을 31,101절 전수 비교 → 364절 불일치.
//    eunheeroh 쪽은 창1:2를 "하나님의 영"(개역개정 독법)으로 바꿔 두었고 삼상30:31·시72:20이
//    누락되어 있어, 동일성유지권 측면에서 쓰지 않는다.
//  - bolls.life 쪽은 "하나님의 신"·"가라사대" 등 개역한글 독법을 유지하고 절 구성이 완전하며,
//    기존 앱이 이미 같은 출처를 호출해 왔으므로 사용자가 보던 본문과 동일하다.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'src', 'data', 'bible');
const TEMP_DIR = join(ROOT, '.bible-src');
const VERSE_COUNTS = join(ROOT, 'src', 'data', 'verse-counts.json');
const VERSE_LENGTH_STEPS = join(ROOT, 'src', 'data', 'verse-length-steps.json');
const BIBLE_TYPES = join(ROOT, 'src', 'types', 'bible.ts');

const SOURCES = [
  {
    id: 'KRV',
    dir: 'krv',
    label: '개역한글',
    url: 'https://bolls.life/static/translations/KRV.json',
    sha256: '66013c3cadce4162a80ae1066ac5ab192758203819644b53f622fa736058358c',
    expect: { books: 66, chapters: 1189, verses: 31103 },
    attribution: '성경전서 개역한글판 © 대한성서공회',
    license: '저작재산권 만료(2011-12-31). 인격저작권 존속 — 본문 무변경·출처 표기 유지',
  },
  {
    id: 'WEB',
    dir: 'web',
    label: 'WEB (English)',
    url: 'https://bolls.life/static/translations/WEB.json',
    sha256: 'adee02ec8ff183cf2e757e7e2c6355987b52103afbedc7f535c8b8fb1f1f3531',
    expect: { books: 66, chapters: 1189, verses: 31098 },
    attribution: 'World English Bible (public domain)',
    license: '퍼블릭 도메인',
  },
];

/** 파생 데이터의 기준이 되는 역본 — 절 글자수 단계는 개역한글에서 만든다 */
const STEPS_SOURCE = 'KRV';

/** 원 데이터에 남은 마크업 제거. <S>7225</S>는 숫자까지 통째로 버린다. */
function cleanVerse(text) {
  return text
    .replace(/<S>.*?<\/S>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function flagValue(args, name) {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`--${name} 에 파일 경로가 필요하다`);
  }
  return value;
}

async function fetchToFile(url, path) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 다운로드 실패: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(path, buf);
  return buf;
}

/** 원본 바이트 확보 — 어디서 읽었는지를 그대로 기록해 감사 경로를 남긴다 */
async function obtain(source, override) {
  if (override) {
    return { buf: await readFile(override), readFrom: 'local', readPath: override };
  }
  await mkdir(TEMP_DIR, { recursive: true });
  const path = join(TEMP_DIR, `${source.id}.json`);
  if (existsSync(path)) {
    return { buf: await readFile(path), readFrom: 'cache', readPath: path };
  }
  return { buf: await fetchToFile(source.url, path), readFrom: 'download', readPath: source.url };
}

/**
 * bolls 행 배열을 책 → 장 → [절번호, 본문] 구조로 접는다.
 * canon을 넘는 책·장(외경, 시편 151편 등)은 버리고, 정경 범위 안에서 본문이 비는 절은 오류로 본다.
 */
function fold(rows, canon) {
  const books = new Map();
  const dropped = { outsideCanon: 0, beyondChapterCount: 0 };
  const emptyInCanon = [];
  for (const row of rows) {
    const { book, chapter, verse, text } = row;
    const limit = canon.get(book);
    if (limit === undefined) {
      dropped.outsideCanon += 1;
      continue;
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > limit) {
      dropped.beyondChapterCount += 1;
      continue;
    }
    const cleaned = cleanVerse(String(text ?? ''));
    if (!cleaned) {
      emptyInCanon.push(`${book}권 ${chapter}:${verse}`);
      continue;
    }
    if (!books.has(book)) books.set(book, new Map());
    const chapters = books.get(book);
    if (!chapters.has(chapter)) chapters.set(chapter, []);
    chapters.get(chapter).push([verse, cleaned]);
  }
  if (emptyInCanon.length > 0) {
    throw new Error(
      `정경 범위에서 정리 후 빈 절 ${emptyInCanon.length}개: ${emptyInCanon.slice(0, 5).join(', ')}`,
    );
  }
  return { books, dropped };
}

/** 책별 장 배열로 펼치면서 장 누락·절 번호 이상·중복을 검사한다 */
function toBookPayload(order, chapters, chapterCount) {
  const out = [];
  for (let ch = 1; ch <= chapterCount; ch += 1) {
    const verses = chapters.get(ch);
    if (!verses || verses.length === 0) throw new Error(`${order}권 ${ch}장 누락`);
    verses.sort((a, b) => a[0] - b[0]);
    let prev = 0;
    for (const [verse] of verses) {
      if (!Number.isInteger(verse) || verse < 1) {
        throw new Error(`${order}권 ${ch}장 절 번호 이상: ${verse}`);
      }
      if (verse === prev) throw new Error(`${order}권 ${ch}:${verse} 절 중복`);
      prev = verse;
    }
    out.push(verses);
  }
  return out;
}

function indexModule(id, orders) {
  const entries = orders.map((o) => `  ${o}: () => require('./${o}.json') as BundledBook,`).join('\n');
  return `// 생성 파일 — scripts/build-bible-text.mjs 가 만든다. 직접 고치지 말 것.
// 책별 JSON을 지연 require로 묶어, 펼쳐 본 책의 본문만 메모리에 올린다.

import type { BundledBook } from '../../../types/bundledBible';

export const ${id}_BOOKS: Record<number, () => BundledBook> = {
${entries}
};
`;
}

/** 장 완독 기준: 번들된 역본 중 최소 절 수. 어느 역본으로 읽어도 장을 끝낼 수 있어야 한다. */
function buildVerseCounts(verseCounts, nameKo, perVersionCounts) {
  const changes = [];
  const books = verseCounts.books.map((book) => {
    const verses = [];
    for (let ch = 1; ch <= book.chapterCount; ch += 1) {
      const key = `${book.order}:${ch}`;
      const each = SOURCES.map((s) => perVersionCounts.get(s.id).get(key));
      const min = Math.min(...each);
      if (book.verses[ch - 1] !== min) {
        const detail = SOURCES.map((s, i) => `${s.id} ${each[i]}`).join(' / ');
        changes.push(`${nameKo.get(book.order)} ${ch}장: ${book.verses[ch - 1]} → ${min} (${detail})`);
      }
      verses.push(min);
    }
    return { ...book, totalVerses: verses.reduce((s, n) => s + n, 0), verses };
  });

  return {
    changes,
    payload: {
      version: `bundled ${SOURCES.map((s) => s.id).join('+')} (min per chapter)`,
      source: 'scripts/build-bible-text.mjs — src/data/bible/MANIFEST.json 참조',
      note: '장 완독 기준은 번들 역본(개역한글·WEB) 중 절 수가 적은 쪽. 어느 역본으로 읽어도 장이 완료되도록 한다.',
      totalBooks: books.length,
      totalChapters: books.reduce((s, b) => s + b.chapterCount, 0),
      totalVerses: books.reduce((s, b) => s + b.totalVerses, 0),
      books,
    },
  };
}

/**
 * 절 그리드 점 크기용 글자수 단계(0 소 / 1 중 / 2 대)를 개역한글 본문에서 만든다.
 * 경계는 전체 절 글자수의 3분위. 장별 절 수가 기준보다 많은 역본이 있으므로,
 * 기준 절 번호(1..n) 이하인 절만 골라 쓴다(뒤에서 자르는 게 아니라 번호로 맞춘다).
 */
function buildVerseLengthSteps(books, sourceBooks) {
  const lengths = [];
  const perBook = new Map();
  for (const book of books) {
    const chapters = sourceBooks.get(book.order);
    const own = [];
    chapters.forEach((verses, i) => {
      const required = book.verses[i];
      const selected = verses.filter(([verse]) => verse <= required);
      if (selected.length !== required) {
        throw new Error(
          `${book.name_en} ${i + 1}장: ${STEPS_SOURCE}에서 1..${required}절 중 ${selected.length}개만 찾음`,
        );
      }
      for (const [, text] of selected) {
        const n = [...text].length;
        own.push(n);
        lengths.push(n);
      }
    });
    perBook.set(book.name_en, own);
  }

  const sorted = [...lengths].sort((a, b) => a - b);
  const smallLt = sorted[Math.floor(sorted.length / 3)];
  const mediumLt = sorted[Math.floor((sorted.length * 2) / 3)];
  const step = (n) => (n < smallLt ? '0' : n < mediumLt ? '1' : '2');

  const stepsByBook = {};
  for (const [name, own] of perBook) stepsByBook[name] = own.map(step).join('');

  return {
    total: lengths.length,
    thresholds: { smallLt, mediumLt },
    payload: {
      basis: `${STEPS_SOURCE} 절 글자수 3분위(tertile) — scripts/build-bible-text.mjs 가 번들 본문에서 생성`,
      thresholds: { small_lt: smallLt, medium_lt: mediumLt },
      steps_legend: { 0: '소', 1: '중', 2: '대' },
      books: stepsByBook,
    },
  };
}

/** 도메인 상수 TOTAL_VERSES를 생성 결과에 맞춘다 */
async function writeTotalVerses(total) {
  const source = await readFile(BIBLE_TYPES, 'utf8');
  const pattern = /export const TOTAL_VERSES = \d+;/;
  if (!pattern.test(source)) throw new Error('src/types/bible.ts 에서 TOTAL_VERSES 선언을 찾지 못했다');
  await writeFile(BIBLE_TYPES, source.replace(pattern, `export const TOTAL_VERSES = ${total};`), 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  const acceptSha = args.includes('--accept-sha');

  const verseCounts = JSON.parse(await readFile(VERSE_COUNTS, 'utf8'));
  const canon = new Map(verseCounts.books.map((b) => [b.order, b.chapterCount]));
  const nameKo = new Map(verseCounts.books.map((b) => [b.order, b.name_ko]));

  // ── 1단계: 모든 원본을 읽고 검증한다. 디스크는 아직 건드리지 않는다. ──
  const prepared = [];
  const seenSha = new Map();
  for (const source of SOURCES) {
    const { buf, readFrom, readPath } = await obtain(source, flagValue(args, source.id.toLowerCase()));
    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (sha256 !== source.sha256) {
      if (!acceptSha) {
        throw new Error(
          `${source.id} 원본이 고정값과 다르다.\n  기대 ${source.sha256}\n  실제 ${sha256}\n` +
            '  의도한 교체라면 --accept-sha 로 받아들이고, SOURCES의 sha256·expect를 갱신할 것.',
        );
      }
      process.stdout.write(`${source.id} SHA-256 변경 수용: ${sha256}\n`);
    }
    const already = seenSha.get(sha256);
    if (already) throw new Error(`${source.id}와 ${already}의 원본이 동일하다 (경로 지정 오류)`);
    seenSha.set(sha256, source.id);

    const rows = JSON.parse(buf.toString('utf8'));
    if (!Array.isArray(rows)) throw new Error(`${source.id}: 배열이 아님`);

    const { books, dropped } = fold(rows, canon);
    if (books.size !== canon.size) {
      throw new Error(`${source.id}: 책 수 ${books.size} (기대 ${canon.size})`);
    }

    const payloads = new Map();
    const counts = new Map();
    let chapterTotal = 0;
    let verseTotal = 0;
    const orders = [...books.keys()].sort((a, b) => a - b);
    for (const order of orders) {
      const chapters = toBookPayload(order, books.get(order), canon.get(order));
      payloads.set(order, chapters);
      chapterTotal += chapters.length;
      chapters.forEach((verses, i) => {
        counts.set(`${order}:${i + 1}`, verses.length);
        verseTotal += verses.length;
      });
    }

    const actual = { books: books.size, chapters: chapterTotal, verses: verseTotal };
    for (const [key, want] of Object.entries(source.expect)) {
      if (actual[key] !== want) {
        throw new Error(`${source.id}: ${key} ${actual[key]} (기대 ${want})`);
      }
    }

    prepared.push({ source, sha256, readFrom, readPath, orders, payloads, counts, actual, dropped });
    process.stdout.write(
      `${source.id}: ${actual.books}권 / ${actual.chapters}장 / ${actual.verses}절` +
        ` (정경 외 ${dropped.outsideCanon}행, 장 범위 초과 ${dropped.beyondChapterCount}행)\n`,
    );
  }

  // ── 2단계: 파생 데이터를 이번 실행의 절 수로 계산한다 ──
  const perVersionCounts = new Map(prepared.map((p) => [p.source.id, p.counts]));
  const { payload: nextCounts, changes } = buildVerseCounts(verseCounts, nameKo, perVersionCounts);
  const stepsSource = prepared.find((p) => p.source.id === STEPS_SOURCE);
  if (!stepsSource) throw new Error(`${STEPS_SOURCE} 원본이 없어 절 글자수 단계를 만들 수 없다`);
  const steps = buildVerseLengthSteps(nextCounts.books, stepsSource.payloads);
  if (steps.total !== nextCounts.totalVerses) {
    throw new Error(`글자수 단계 ${steps.total}개 != 기준 절 수 ${nextCounts.totalVerses}`);
  }

  const manifest = {
    generatedAt: new Date().toISOString().slice(0, 10),
    sources: prepared.map((p) => ({
      id: p.source.id,
      label: p.source.label,
      url: p.source.url,
      sha256: p.sha256,
      readFrom: p.readFrom,
      readPath: p.readPath,
      attribution: p.source.attribution,
      license: p.source.license,
      ...p.actual,
      dropped: p.dropped,
    })),
  };

  // ── 3단계: 여기서부터 디스크를 건드린다 ──
  await rm(OUT_DIR, { recursive: true, force: true });
  for (const p of prepared) {
    const dir = join(OUT_DIR, p.source.dir);
    await mkdir(dir, { recursive: true });
    for (const order of p.orders) {
      const payload = { version: p.source.id, order, chapters: p.payloads.get(order) };
      await writeFile(join(dir, `${order}.json`), `${JSON.stringify(payload)}\n`, 'utf8');
    }
    await writeFile(join(dir, 'index.ts'), indexModule(p.source.id, p.orders), 'utf8');
  }
  await writeFile(join(OUT_DIR, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(VERSE_COUNTS, `${JSON.stringify(nextCounts, null, 2)}\n`, 'utf8');
  await writeFile(VERSE_LENGTH_STEPS, `${JSON.stringify(steps.payload, null, 2)}\n`, 'utf8');
  await writeTotalVerses(nextCounts.totalVerses);

  process.stdout.write(
    `verse-counts.json 갱신: ${nextCounts.totalBooks}권 / ${nextCounts.totalChapters}장 / ${nextCounts.totalVerses}절\n` +
      `verse-length-steps.json 갱신: ${steps.total}절, 경계 ${steps.thresholds.smallLt}/${steps.thresholds.mediumLt}자\n` +
      `src/types/bible.ts TOTAL_VERSES = ${nextCounts.totalVerses}\n`,
  );
  if (changes.length > 0) {
    process.stdout.write(`절 수 변경 ${changes.length}건:\n${changes.map((m) => `  ${m}`).join('\n')}\n`);
  }
  if (!args.includes('--keep-temp')) await rm(TEMP_DIR, { recursive: true, force: true });
}

main().catch((error) => {
  process.stderr.write(`번들 생성 실패: ${error.stack ?? error.message}\n`);
  process.exit(1);
});
