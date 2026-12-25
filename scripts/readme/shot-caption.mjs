// README 대표 그림의 설명 글(R-355) — 찍은 날 · 화면의 날을 손으로 적지 않고 찍을 때 남긴 기록(docs/readme/sales-1280.json)에서 만든다.
// 고치기 전: 그림은 다시 찍었는데(그저께로 고정한 날이 바뀜) README 설명은 「하루(12월 22일) · 2026-12-24 찍음」 그대로였다(블랙박스 4회차).
// scripts/readme-shot.mjs가 찍은 뒤 기록을 쓰고 README 그림 줄을 고친다 · test/unit/readme-shot.test.mjs가 README 줄 = 기록을 본다
import { dateText } from "kriedombu-ui"

export const SHOT_JSON = "docs/readme/sales-1280.json"
export const SHOT_PNG = "docs/readme/sales-1280.png"

/**
 * @param {{ day: string, shotDay: string }} rec day: 화면에 고른 날 · shotDay: 찍은 날(한국)
 */
export function captionOf(rec) {
  const day = dateText(rec.day, { style: "monthDay", today: rec.shotDay })
  return `통합 매출 첫 화면 — 고객사 A 관리자 · 하루(${day} — 찍은 날의 그저께. 어제는 06시 예약 수집 전이면 반쪽 날이라 그저께로 고정) 매출 · 광고비 · ROAS · 간이 손익 · 매출 추이 · 수집 상태(${rec.shotDay} 공개 주소에서 찍음 · scripts/readme-shot.mjs)`
}

/** README의 그림 줄 꼴 */
export const imageLineOf = (
  /** @type {{ day: string, shotDay: string }} */ rec,
) => `![${captionOf(rec)}](${SHOT_PNG})`

/** README에서 그림 줄을 찾는 꼴(설명은 무엇이든) */
export const IMAGE_LINE = /^!\[[^\]\n]*\]\(docs\/readme\/sales-1280\.png\)$/m
