// 브랜드가 없는 계정(모의은행 K — 고객사에 하나 · 뒤 순서 13)의 브랜드 칸 글 — docs/spec/screens.md 「고객사 전체」.
// 계정을 브랜드와 묶는 조회는 `LEFT JOIN brand b`로 묶고 이름은 BRAND_NAME으로 낸다 — INNER JOIN이면 은행 계정이 소리 없이 빠진다
// (2854689 CI: 내보내기 줄 20 ≠ 작업 21). 판매 · 광고 · 정산서만 보는 조회는 정적 검사의 예외 목록에 까닭과 함께 둔다

export const NO_BRAND = "고객사 전체"

/** SQL 조각 — 별칭 b(brand)를 LEFT JOIN한 조회의 브랜드 이름 */
export const BRAND_NAME = `coalesce(b.name, '${NO_BRAND}')`
