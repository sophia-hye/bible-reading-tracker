import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/*
  이 테스트는 본문을 글자로 읽는다(premiumView.test.ts, routeGate.test.ts와 같은 방식).

  왜 lib/i18n.ts를 불러오지 않는가: 그 파일은 스토어를 거쳐 Supabase까지 끌고 오므로
  테스트 환경에서 그대로 읽히지 않는다. 여기서 볼 것은 "표에 무엇이 적혀 있는가"이고,
  그것은 글자로 읽어도 똑같이 드러난다.

  왜 필요한가: t()는 키를 string으로 받아, 없는 키를 써도 타입체크가 잡지 못한다. 그런
  키는 화면에 'more.themeSystem' 같은 코드 글자로 그대로 나온다 - 쓰는 사람에게 보여서는
  안 될 모습이다. 실제로 한 번 그렇게 나갔다.
*/

const ROOT = join(__dirname, '..');
const I18N_SRC = readFileSync(join(ROOT, 'lib', 'i18n.ts'), 'utf8');

/** i18n.ts의 한 표에서 키와 값을 읽는다 */
function table(name: string): Map<string, string> {
  const from = I18N_SRC.indexOf(`const ${name}: Dict = {`);
  if (from === -1) throw new Error(`표를 찾지 못했습니다: ${name}`);
  const to = I18N_SRC.indexOf('\n};', from);
  const body = I18N_SRC.slice(from, to);
  const out = new Map<string, string>();
  for (const m of body.matchAll(/^ {2}'([^']+)':\s*(.*?),?$/gm)) {
    out.set(m[1] as string, (m[2] as string).trim());
  }
  return out;
}

const KO = table('KO');
const EN = table('EN');

/** 값에 들어 있는 자리표({n} 같은 것) */
function slots(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** 화면이 실제로 부르는 키 → 어느 파일에서 */
function usedKeys(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of [
    ...sourceFiles(join(ROOT, 'app')),
    ...sourceFiles(join(ROOT, 'components')),
  ]) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)'/g)) {
      found.set(m[1] as string, relative(ROOT, file));
    }
  }
  return found;
}

describe('문구 표', () => {
  it('표를 제대로 읽어 냈다', () => {
    // 정규식이 어긋나 아무것도 못 읽으면 아래 검사들이 조용히 통과해 버린다
    expect(KO.size).toBeGreaterThan(400);
    expect(EN.size).toBeGreaterThan(400);
  });

  it('한글과 영문의 키가 똑같다', () => {
    // 한쪽에만 있으면 그 말을 쓰는 사람에게만 코드 글자가 보인다
    expect([...KO.keys()].filter((k) => !EN.has(k)).sort()).toEqual([]);
    expect([...EN.keys()].filter((k) => !KO.has(k)).sort()).toEqual([]);
  });

  it('빈 문구가 없다', () => {
    const empty: string[] = [];
    for (const [key, value] of KO) if (value === "''" || value === '') empty.push(`ko:${key}`);
    for (const [key, value] of EN) if (value === "''" || value === '') empty.push(`en:${key}`);
    expect(empty.sort()).toEqual([]);
  });

  it('자리표({n} 같은 것)가 두 말에서 같다', () => {
    // 한쪽에만 {n}이 있으면 그 말에서는 숫자가 빠지거나 글자 그대로 남는다
    const off: string[] = [];
    for (const [key, ko] of KO) {
      const en = EN.get(key);
      if (en === undefined) continue;
      const a = slots(ko).join(',');
      const b = slots(en).join(',');
      if (a !== b) off.push(`${key}: ko={${a}} en={${b}}`);
    }
    expect(off.sort()).toEqual([]);
  });
});

describe('화면이 부르는 키', () => {
  it('읽어 낸 키가 어느 정도 있다', () => {
    expect(usedKeys().size).toBeGreaterThan(200);
  });

  it('부르는 키가 모두 표에 있다', () => {
    // 없으면 화면에 'more.themeSystem'처럼 코드 글자가 그대로 나온다
    const missing: string[] = [];
    for (const [key, file] of usedKeys()) {
      if (!KO.has(key)) missing.push(`${key} (한글 없음, ${file})`);
      if (!EN.has(key)) missing.push(`${key} (영문 없음, ${file})`);
    }
    expect(missing.sort()).toEqual([]);
  });
});
