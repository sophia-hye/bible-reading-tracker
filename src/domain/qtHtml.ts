// QT를 종이에 앉히는 틀 — 순수 함수 (Domain). FR-30, 계획 2.63.
//
// 글자로 쏟아내던 것을 PDF로 바꾼다. 일곱 칸을 이름표째 늘어놓으면 한 편만도 길어서
// 단톡방에서는 읽히지 않고, 한 해치는 붙여 넣을 자리조차 없다. 종이 모양이면 길이가
// 문제가 되지 않는다 - 넘기면 되기 때문이다.
//
// 이 파일은 HTML만 만든다. 그것을 PDF로 굽는 일은 화면 쪽(expo-print)이다.
// 도메인에 두는 이유: 틀이 곧 규칙이라서 테스트로 지킬 수 있어야 한다 - 쓰지 않은 칸이
// 빈 이름표로 남지 않는지, 사람이 쓴 꺾쇠가 태그가 되지 않는지.
//
// 말은 들고 있지 않는다. 이름표도 날짜도 다 받아서 쓴다(labels).

/** 종이에 찍을 말들 — 화면이 i18n에서 풀어 넘긴다 */
export interface QtHtmlLabels {
  appName: string;
  tagline: string;
  /** 표지 한 줄. 카드 한 장일 때는 쓰지 않는다 */
  docTitle: string;
  verse: string;
  title: string;
  summary: string;
  question: string;
  body: string;
  application: string;
  prayer: string;
  untitled: string;
}

/** 종이에 앉힐 QT 한 편 — 날짜는 이미 사람 말로 풀려 있다 */
export interface QtHtmlEntry {
  qtOn: string;
  dayLabel: string;
  monthLabel: string;
  verseRef: string;
  title: string;
  summary: string;
  question: string;
  body: string;
  application: string;
  prayer: string;
}

export interface QtHtmlOptions {
  /** 한 편짜리 카드 — 표지를 두지 않고 글만 앉힌다 */
  card?: boolean;
}

/**
 * HTML에 그대로 넣어도 안전한 글자로.
 *
 * 사람이 쓴 글이 들어오는 자리다. 묵상에 "<생각>"이라고 적은 사람의 글이 태그로 먹혀
 * 사라지거나, 더 나쁘게는 문서를 깨뜨린다.
 */
function escape(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 여러 문단으로 적는 글이다 — 줄바꿈을 살려서 옮긴다 */
function escapeBlock(raw: string): string {
  return escape(raw).replace(/\n/g, '<br>');
}

/** 적힌 칸만, 양식 차례로 */
function sections(e: QtHtmlEntry, l: QtHtmlLabels): string {
  const order: ReadonlyArray<readonly [string, string]> = [
    [l.summary, e.summary],
    [l.question, e.question],
    [l.body, e.body],
    [l.application, e.application],
    [l.prayer, e.prayer],
  ];
  return order
    .filter(([, text]) => typeof text === 'string' && text.trim() !== '')
    .map(
      ([label, text]) =>
        `<div class="sec"><div class="lab">${escape(label)}</div>` +
        `<div class="txt">${escapeBlock(text.trim())}</div></div>`,
    )
    .join('');
}

/** 앱의 밝은 팔레트를 그대로 쓴다 (src/domain/theme.ts) — 종이도 같은 앱으로 보여야 한다 */
const STYLE = `
  @page { margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #FAF9F6;
    color: #333333;
    font-family: -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif;
    font-size: 11pt;
    line-height: 1.75;
  }
  .cover { padding: 30mm 0 14mm; border-bottom: 1px solid #ECEAE4; margin-bottom: 10mm; }
  .brand { font-size: 13pt; font-weight: 700; color: #B91C1C; letter-spacing: -0.2pt; }
  .tag { font-size: 9.5pt; color: #8A8780; margin-top: 2mm; }
  .docTitle { font-size: 20pt; font-weight: 700; color: #111111; margin-top: 12mm; }
  .month {
    margin: 12mm 0 5mm;
    font-size: 10pt;
    font-weight: 700;
    color: #8A8780;
    border-bottom: 1px solid #ECEAE4;
    padding-bottom: 2mm;
  }
  .entry {
    background: #FFFFFF;
    border: 1px solid #ECEAE4;
    border-radius: 4mm;
    padding: 7mm 7mm 5mm;
    margin-bottom: 6mm;
    page-break-inside: avoid;
  }
  .day { font-size: 9pt; font-weight: 600; color: #8A8780; }
  .ref { font-size: 10pt; font-weight: 600; color: #B91C1C; margin-top: 1mm; }
  .head { font-size: 15pt; font-weight: 700; color: #111111; margin: 1mm 0 4mm; }
  .sec { margin-top: 4mm; }
  .lab {
    font-size: 8.5pt;
    font-weight: 700;
    color: #8A8780;
    letter-spacing: 0.3pt;
    margin-bottom: 1mm;
  }
  .txt { font-size: 11pt; color: #333333; white-space: normal; }
  .foot {
    margin-top: 10mm;
    padding-top: 4mm;
    border-top: 1px solid #ECEAE4;
    font-size: 8.5pt;
    color: #C4C0B8;
    text-align: center;
  }
  .cardHead { padding-bottom: 6mm; }
`;

/**
 * QT들을 한 장의 HTML 문서로. 달이 바뀌는 자리에만 머리글을 둔다.
 *
 * 들어온 차례를 그대로 쓴다 — 부르는 쪽이 이미 세워서 넘긴다(groupQtByMonth).
 * 여기서 또 정렬하면 "내보낸 차례"와 "화면에서 본 차례"가 갈릴 수 있다.
 *
 * `card`는 한 편짜리다. 표지 대신 이름 한 줄만 얹는다 — 한 편을 보내는데 표지가 먼저
 * 나오면 받는 쪽이 한 장을 더 넘겨야 글에 닿는다.
 */
export function qtExportHtml(
  entries: readonly QtHtmlEntry[],
  labels: QtHtmlLabels,
  options: QtHtmlOptions = {},
): string {
  const card = options.card === true;
  const head = card
    ? `<div class="cover cardHead"><div class="brand">${escape(labels.appName)}</div>` +
      `<div class="tag">${escape(labels.tagline)}</div></div>`
    : `<div class="cover"><div class="brand">${escape(labels.appName)}</div>` +
      `<div class="tag">${escape(labels.tagline)}</div>` +
      `<div class="docTitle">${escape(labels.docTitle)}</div></div>`;

  let lastMonth = '';
  const parts: string[] = [];
  for (const e of entries) {
    if (!card && e.monthLabel !== lastMonth) {
      parts.push(`<div class="month">${escape(e.monthLabel)}</div>`);
      lastMonth = e.monthLabel;
    }
    const heading = e.title.trim() === '' ? labels.untitled : e.title.trim();
    parts.push(
      `<div class="entry">` +
        `<div class="day">${escape(e.dayLabel)}</div>` +
        (e.verseRef.trim() === '' ? '' : `<div class="ref">${escape(e.verseRef.trim())}</div>`) +
        `<div class="head">${escape(heading)}</div>` +
        sections(e, labels) +
        `</div>`,
    );
  }

  return (
    `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escape(card ? labels.appName : labels.docTitle)}</title>` +
    `<style>${STYLE}</style></head><body>` +
    head +
    parts.join('') +
    `<div class="foot">${escape(labels.appName)}</div>` +
    `</body></html>`
  );
}
