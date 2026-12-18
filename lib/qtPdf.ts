// QT를 PDF로 구워 내보낸다 — 화면과 네이티브 사이 (lib).
//
// 틀(HTML)은 src/domain/qtHtml.ts에 있고 여기는 굽고 건네는 일만 한다. 나누어 둔 이유:
// 틀은 규칙이라 테스트로 지켜야 하고(쓰지 않은 칸이 남지 않는지, 꺾쇠가 태그가 되지
// 않는지), 굽는 일은 기기가 하는 일이라 테스트로 지킬 것이 없다.

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
import { qtExportHtml, type QtHtmlEntry, type QtHtmlLabels } from '../src/domain/qtHtml';
import type { UiLocale } from '../src/domain/uiLocale';
import { appName, appTagline } from './brand';

/**
 * 종이에 찍을 말들을 한 묶음으로.
 *
 * 도메인(qtHtml)은 말을 들고 있지 않아서 이름표를 다 받아 쓴다. 그 묶음을 만드는 일을
 * 두 화면(한 편 공유, 한 해 내보내기)이 똑같이 하므로 여기 모은다.
 */
export function qtPdfLabels(
  t: (key: string, vars?: Record<string, string | number>) => string,
  locale: UiLocale,
  docTitle: string,
): QtHtmlLabels {
  return {
    appName: appName(locale),
    tagline: appTagline(locale),
    docTitle,
    verse: t('qt.verseLabel'),
    title: t('qt.titleLabel'),
    summary: t('qt.summaryLabel'),
    question: t('qt.questionLabel'),
    body: t('qt.bodyLabel'),
    application: t('qt.applicationLabel'),
    prayer: t('qt.prayerLabel'),
    untitled: t('qt.untitled'),
  };
}

export interface ShareQtPdfInput {
  entries: readonly QtHtmlEntry[];
  labels: QtHtmlLabels;
  /** 한 편짜리 카드인가 — 표지를 두지 않는다 */
  card?: boolean;
  /** 공유 시트 머리에 뜰 말 */
  dialogTitle: string;
}

/**
 * PDF로 구워 공유 시트에 올린다. 건넸으면 true.
 *
 * 파일 이름은 expo-print가 정하는 대로 둔다. 바꾸려면 파일을 옮겨야 하는데, SDK 58의
 * expo-file-system은 새 File/Directory API로 바뀌어 move가 있는지 확인하지 못했다 -
 * 확인하지 못한 API를 쓰느니 이름을 포기한다. 문서 안쪽에는 표지와 제목이 찍히므로
 * 받는 사람이 무엇인지 모르지 않는다.
 *
 * 구운 파일은 앱 캐시에 있다. 운영체제가 언제든 비우는 자리이므로 들고 있지 않는다 -
 * 바로 건네고 잊는다(사용자가 고른 앱이 제 사본을 가진다).
 */
export async function shareQtPdf(input: ShareQtPdfInput): Promise<boolean> {
  const html = qtExportHtml(input.entries, input.labels, { card: input.card === true });
  const { uri } = await Print.printToFileAsync({ html });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: input.dialogTitle,
    });
    return true;
  }
  // 공유 시트가 없는 자리(웹 등)에서는 주소라도 넘긴다 - 아무 일도 없는 것보다 낫다
  if (Platform.OS === 'web') return false;
  await Share.share({ url: uri });
  return true;
}
