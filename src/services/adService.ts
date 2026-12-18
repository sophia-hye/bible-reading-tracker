// 전면광고 빈도를 기기에 기록하는 흐름 (FR-47).
//
// 판정 규칙은 src/domain/adPolicy.ts에 있고, 여기서는 "확인하고 바로 기록한다"를 한 번에 묶는다.
// 둘을 떼어 놓으면 화면 두 곳에서 동시에 물어봤을 때 둘 다 띄워 하루 상한을 넘을 수 있다.
//
// 저장소 읽기·쓰기가 비동기라 묶는 것만으로는 부족하다 — 같은 틱에 두 번 물으면 둘 다
// 같은 횟수를 읽고 둘 다 통과한다. 그래서 claim을 한 줄로 **직렬화**한다. 전면광고 두 장이
// 겹쳐 뜨는 것은 AdMob 과다 노출 위반(송출 중지 사유)이다.

import {
  AdFrequency,
  NO_ADS_SHOWN,
  afterInterstitial,
  canShowInterstitial,
} from '../domain/adPolicy';
import { KeyValueStore } from './keyValue';

const FREQUENCY_KEY = 'brt_ad_frequency';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD'이고 실제로 있는 날짜인가 — '2099-99-99'처럼 형식만 맞는 값을 걸러낸다 */
function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * 저장된 값을 믿지 않고 모양을 맞춘다 — 깨진 값 하나로 상한이 무력화되지 않게.
 *
 * `day`는 실제로 있는 날짜인지까지 본다. 아무 문자열이나 받으면 `day: '2099-01-01'` 하나로
 * "오늘과 같은 날"이 영원히 거짓이 되어 하루 상한 비교 자체가 건너뛰어진다.
 * (저장소를 지우면 횟수는 언제든 0으로 돌아간다 — 기기 안의 기록이므로 막을 수 없다.
 *  그래도 한 번에 한 장이라는 쿨다운은 남으므로 광고가 쏟아지지는 않는다.)
 */
function sanitize(raw: unknown): AdFrequency {
  if (typeof raw !== 'object' || raw === null) return NO_ADS_SHOWN;
  const { day, shownToday, lastShownAt } = raw as Record<string, unknown>;
  if (!isDay(day)) return NO_ADS_SHOWN;
  if (!Number.isInteger(shownToday) || (shownToday as number) < 0) return NO_ADS_SHOWN;
  return {
    day,
    shownToday: shownToday as number,
    lastShownAt: typeof lastShownAt === 'string' ? lastShownAt : null,
  };
}

export async function loadFrequency(store: KeyValueStore): Promise<AdFrequency> {
  try {
    const raw = await store.get(FREQUENCY_KEY);
    return raw === null ? NO_ADS_SHOWN : sanitize(JSON.parse(raw));
  } catch {
    return NO_ADS_SHOWN;
  }
}

async function tryClaim(store: KeyValueStore, nowISO: string, premium: boolean): Promise<boolean> {
  const frequency = await loadFrequency(store);
  if (!canShowInterstitial(frequency, nowISO, premium)) return false;
  try {
    await store.set(FREQUENCY_KEY, JSON.stringify(afterInterstitial(frequency, nowISO)));
  } catch (error) {
    console.warn('광고 노출 횟수 기록 실패:', error);
    return false;
  }
  return true;
}

/** 진행 중인 claim — 다음 claim은 이것이 끝난 뒤에 횟수를 읽는다 */
let chain: Promise<unknown> = Promise.resolve();

/**
 * 지금 전면광고를 띄워도 되는지 묻고, 띄워도 된다면 그 자리에서 횟수를 기록한다.
 * `true`를 받았으면 반드시 광고를 띄운다 — 한 번으로 세어 두었기 때문이다.
 *
 * 호출이 겹쳐도 한 번에 하나씩 처리한다(앞의 claim이 기록을 끝낸 뒤 다음이 읽는다).
 * 횟수를 저장하지 못하면 `false`다. 세지 못한 광고를 띄우면 하루 상한이 무너지고,
 * AdMob 정책 위반(과다 노출)은 광고 송출 중지로 이어진다.
 */
export function claimInterstitial(
  store: KeyValueStore,
  nowISO: string,
  premium: boolean,
): Promise<boolean> {
  const run = chain.then(() => tryClaim(store, nowISO, premium));
  // 앞의 claim이 실패해도 줄이 끊기지 않게 한다
  chain = run.catch(() => undefined);
  return run;
}
