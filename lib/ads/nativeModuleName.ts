// 광고 SDK가 등록하는 네이티브 모듈 이름.
//
// 세 곳(초기화·광고 카드·테스트 단위 ID)에서 같은 이름으로 물어야 한다 — 한 곳만
// 빠뜨리면 그 경로에서 또 빨간 화면이 뜬다(2026-12-13에 실제로 그랬다).
export const ADS_NATIVE_MODULE = 'RNGoogleMobileAdsModule';
