# 인앱 상품 등록 명세

콘솔 칸에 그대로 옮겨 넣을 수 있게 적었습니다. 2026-12-18 기준.

**코드는 고칠 것이 없습니다.** 앱은 스토어가 주는 가격을 그대로 받아 씁니다
(`app/premium.tsx:97`, 박아 둔 가격 0건). 등록하면 프리미엄 화면에 나타납니다.

> `app/premium.tsx:166`이 `if (price === null) return null`이라 **등록되지 않은 상품은 줄
> 자체가 안 보입니다.** 지금 프리미엄 화면이 비어 보이는 것이 정상입니다.

## 가격

| 상품    | 가격     | 월 환산               |
| ------- | -------- | --------------------- |
| 월 구독 | 3,300원  | 3,300원               |
| 연 구독 | 29,000원 | 2,417원 (약 27% 싸게) |
| 평생    | 79,000원 | 연간 2.7년치          |

근거는 계획 문서 2.70에 적어 두었습니다. **무료 체험은 두지 않습니다** — 무료 기능이
이미 넉넉해서 그 자체가 체험입니다.

> 2026년 한국 가격 등급표는 확인하지 못했습니다. 애플이 2023년에 900개 가격대로 바꾼
> 뒤라 3,300원을 직접 넣을 수 있을 텐데, 선택 가능한 값은 콘솔에서 확인하세요. 안 되면
> 가장 가까운 값(3,300 또는 3,500)으로 하시면 됩니다.

## 상품 ID — 철자가 생명입니다

```
premium.monthly
premium.yearly
premium.lifetime
```

`src/domain/entitlement.ts`의 `PREMIUM_PRODUCTS`와 **한 글자도 달라서는 안 됩니다.**
다르면 앱이 상품을 못 찾고, 그 줄이 화면에서 사라집니다(= 전에 보신 StoreKit error 21).

---

## App Store Connect

### 구독 그룹을 먼저 만듭니다

월과 연을 **한 그룹에 넣어야** 이용자가 서로 갈아탈 수 있습니다. 따로 만들면 월에서
연으로 바꿀 때 둘 다 결제됩니다.

| 칸                      | 값                             |
| ----------------------- | ------------------------------ |
| 참조 이름 (내부용)      | `Hanjanghanjeol Premium`       |
| 그룹 표시 이름 (한국어) | 한장한절 프리미엄              |
| 그룹 표시 이름 (영어)   | One Chapter, One Verse Premium |

### 1. 월 구독

| 칸                 | 값                                                                                |
| ------------------ | --------------------------------------------------------------------------------- |
| 참조 이름          | `Premium Monthly`                                                                 |
| 제품 ID            | `premium.monthly`                                                                 |
| 구독 기간          | 1개월                                                                             |
| 가격               | 3,300원 (대한민국)                                                                |
| 표시 이름 (한국어) | 프리미엄 월간                                                                     |
| 설명 (한국어)      | 광고 없이, 절 단위로 기록하고, 묵상을 돌아보고 내보냅니다. 그룹도 만들 수 있어요. |
| 표시 이름 (영어)   | Premium Monthly                                                                   |
| 설명 (영어)        | No ads, verse-level tracking, QT lookback and export, and you can create groups.  |

### 2. 연 구독

| 칸                 | 값                                               |
| ------------------ | ------------------------------------------------ |
| 참조 이름          | `Premium Yearly`                                 |
| 제품 ID            | `premium.yearly`                                 |
| 구독 기간          | 1년                                              |
| 가격               | 29,000원 (대한민국)                              |
| 표시 이름 (한국어) | 프리미엄 연간                                    |
| 설명 (한국어)      | 프리미엄을 1년 동안. 월간보다 약 27% 저렴합니다. |
| 표시 이름 (영어)   | Premium Yearly                                   |
| 설명 (영어)        | A year of Premium, about 27% less than monthly.  |

### 3. 평생

구독이 아니라 **앱 내 구입 → 비소모성(Non-Consumable)** 입니다. 구독 그룹에 넣지
않습니다.

| 칸                 | 값                                                         |
| ------------------ | ---------------------------------------------------------- |
| 유형               | 비소모성                                                   |
| 참조 이름          | `Premium Lifetime`                                         |
| 제품 ID            | `premium.lifetime`                                         |
| 가격               | 79,000원 (대한민국)                                        |
| 표시 이름 (한국어) | 프리미엄 평생                                              |
| 설명 (한국어)      | 한 번 결제하면 계속 쓰는 프리미엄. 갱신도 해지도 없습니다. |
| 표시 이름 (영어)   | Premium Lifetime                                           |
| 설명 (영어)        | Pay once, keep Premium. No renewals, nothing to cancel.    |

### 그 밖에

- **심사용 스크린샷**이 상품마다 필요합니다. 프리미엄 화면을 찍으시면 되는데, 상품이
  등록돼야 화면에 줄이 나타나므로 **등록 → 빌드로 확인 → 스크린샷** 순서입니다.
- **심사 메모**에 적어 두시면 좋습니다: "프리미엄은 편의 기능입니다. 성경 본문과 읽기
  기록, 개인 묵상, 그룹 참여는 무료로 제공됩니다."
- 테스트하려면 **Users and Access → Sandbox 테스터**를 추가하세요. 상품이 "제출 준비
  완료" 상태여도 샌드박스에서는 동작하므로 **출시가 필요 없습니다.**
- 샌드박스는 빠르게 돕니다 — 1개월이 5분, 1년이 1시간, 여섯 번쯤 갱신 후 멈춥니다.

---

## Google Play Console

### 가장 중요한 것 — 구독을 둘로 만드세요

Play는 "구독 하나에 기본 혜택 여럿"을 권합니다(`premium` 안에 월·연). **그렇게 하면 앱이
상품을 못 찾습니다.** 앱이 `premium.monthly`와 `premium.yearly`를 **각각의 상품 ID로**
찾기 때문입니다.

```
이렇게 (O)                        이렇게 하면 안 됩니다 (X)
구독 premium.monthly              구독 premium
  └ 기본 혜택 monthly               ├ 기본 혜택 monthly
구독 premium.yearly                └ 기본 혜택 yearly
  └ 기본 혜택 yearly
```

근거는 코드에 있습니다. `lib/billing/storeBilling.ts`의 `androidOffers(sku)`가
`fetchProducts({ skus: [sku], type: 'subs' })`로 **상품 ID를 구독 ID로 삼아** 조회하고,
구매한 뒤에도 `purchase.productId !== sku`면 무시합니다.

**기본 혜택도 구독마다 하나씩만** 두세요. 같은 구독에 혜택이 여럿이면 코드가 그중 첫
번째 토큰을 집어 쓰므로, 어느 것이 팔릴지 정해지지 않습니다.

### 1. 구독 `premium.monthly`

| 칸            | 값                                                             |
| ------------- | -------------------------------------------------------------- |
| 제품 ID       | `premium.monthly`                                              |
| 이름 (내부용) | 프리미엄 월간                                                  |
| 혜택 설명     | 광고 없이, 절 단위 기록, 묵상 돌아보기와 내보내기, 그룹 만들기 |
| 기본 혜택 ID  | `monthly`                                                      |
| 자동 갱신     | 예                                                             |
| 결제 주기     | 1개월                                                          |
| 무료 체험     | 없음                                                           |
| 가격          | 3,300원 (대한민국)                                             |

### 2. 구독 `premium.yearly`

| 칸            | 값                                 |
| ------------- | ---------------------------------- |
| 제품 ID       | `premium.yearly`                   |
| 이름 (내부용) | 프리미엄 연간                      |
| 혜택 설명     | 프리미엄 1년. 월간보다 약 27% 저렴 |
| 기본 혜택 ID  | `yearly`                           |
| 자동 갱신     | 예                                 |
| 결제 주기     | 1년                                |
| 무료 체험     | 없음                               |
| 가격          | 29,000원 (대한민국)                |

### 3. 인앱 상품 `premium.lifetime`

구독이 아니라 **인앱 상품**입니다.

| 칸      | 값                                                         |
| ------- | ---------------------------------------------------------- |
| 제품 ID | `premium.lifetime`                                         |
| 이름    | 프리미엄 평생                                              |
| 설명    | 한 번 결제하면 계속 쓰는 프리미엄. 갱신도 해지도 없습니다. |
| 가격    | 79,000원 (대한민국)                                        |

### 그 밖에

- 세 상품 모두 **활성(active)** 으로 바꾸세요. 초안 상태면 앱에 안 보입니다.
- **설정 → 라이선스 테스트**에 테스트할 계정을 추가하세요.
- **Play 결제는 Play가 서명한 빌드에서만 동작합니다.** 지금 가진 preview APK로는 테스트할
  수 없습니다. `production` 프로필로 빌드한 AAB를 **내부 테스트 트랙**에 올려야 합니다
  (공개 출시가 아닙니다).

---

## 다른 나라

한국 가격만 넣으면 두 스토어 모두 나머지 나라는 환율로 자동 환산합니다. 앱에 영어가 있지만
처음에는 그대로 두셔도 됩니다 — 나중에 나라별로 손볼 수 있습니다.

## 유료 역본은 여기 없습니다

`version.*` 상품은 저작권자에게 판매 건수를 정산해야 해서 **역본별로 따로 등록**해야 하고
사후 분리가 안 됩니다(FR-53). 대한성서공회 허락을 받은 뒤에 별도로 등록합니다. 지금은
`versionCatalog.blocked`로 판매가 잠겨 있습니다.

## 이미지와 심사 메모 (2026-12-18 등록 완료)

상품마다 칸이 둘입니다. **요구사항이 다릅니다.**

| 칸              | 필수 | 크기      | 형식                                   |
| --------------- | ---- | --------- | -------------------------------------- |
| 심사 스크린샷   | 필수 | 기기 규격 | PNG/JPG                                |
| 프로모션 이미지 | 선택 | 1024×1024 | 72dpi, RGB, 평탄화, 모서리 둥글지 않게 |

**심사 스크린샷은 아무 크기나 안 됩니다.** 애플이 정한 기기 해상도 중 하나여야 합니다
(1290×2796을 썼습니다 — 6.7인치 아이폰). 임의 크기를 올리면 거부됩니다.

프로모션 이미지에는 **가격을 넣지 않았습니다.** 전 세계 모든 지역에 같은 이미지가
나가는데 나라마다 가격이 다르고 바뀌기도 합니다.

산출물은 `~/Downloads/hanjanghanjeol-release/`에 있고, 화면 문구·색은 `app/premium.tsx`와
`lib/theme.ts`에서 읽어 그린 것입니다. **실기기 촬영본이 아닙니다** — 스토어 판매
페이지용 스크린샷은 따로 찍어야 합니다.

### 심사 메모 (세 상품 공통)

진입 경로를 적어 두지 않으면 심사자가 프리미엄 화면을 못 찾습니다. 로그인 없이 들어갈
수 있다는 것과, **성경 본문이 유료가 아니라는 것**을 먼저 밝힙니다.

```
No account or sign-in is required to reach or test this in-app purchase.

HOW TO REACH THE PURCHASE SCREEN
1. Launch the app. On the first screen, tap "Language" to switch to English.
2. Tap "Start free". No sign-up is required.
3. Choose a Bible translation, then tap "Continue".
4. Choose a reading goal, then tap "Start reading".
5. On the Home tab, tap the gear icon in the top right to open "Settings".
6. Tap "Premium". All three products are listed there with their prices.

WHAT THIS PURCHASE UNLOCKS
Premium is a convenience upgrade. It removes ads and adds optional
features: verse-level progress tracking, custom reading plans, per-chapter
notes and highlights, a home screen widget, a year-end report, per-book
reading cycles, and creating a reading group.

WHAT IS FREE WITHOUT ANY PURCHASE
The complete Bible text, chapter-level reading progress, reading
statistics, personal devotional (QT) writing, and joining a group by
invitation. No scripture content is behind the paywall.

THE THREE PRODUCTS
- premium.monthly and premium.yearly are auto-renewable subscriptions in
  the "Hanjanghanjeol Premium" group. A customer holds only one at a time
  and can switch between them.
- premium.lifetime is a non-consumable one-time purchase.
All three unlock exactly the same features. They differ only in billing
period and price.

OPTIONAL ACCOUNT
An account is needed only for shared group features (group reading
progress and prayer requests). It is not needed to read the Bible, track
progress, write devotionals, or purchase premium. Sign-in supports both
email with password and phone with SMS code.
```

진입 경로의 영어 문구는 `lib/i18n.ts`의 en 블록과 대조한 것입니다. 화면 이름이 바뀌면
이 메모도 같이 고쳐야 합니다 — `more.title`은 "Settings"이지 "More"가 아닙니다.
