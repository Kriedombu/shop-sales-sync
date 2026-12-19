// 와이어프레임 SC-2.2 지표 칸 고르기 · SC-2.3 지표 정의(W8k · 17장) — 통합 매출 위 가운데 창
// 창 3/4 · × 3/3 · 저장 창 아래 3/3 · 명시 저장 6/7 · 고른 지표(⠿ · 고정 · 빼기) / 더 고를 지표(⊕) · 정의: 이름 오른쪽 ⓘ 말풍선 3/5
import { Stack } from "kriedombu-ui"
import { FlatRegion } from "../box"
import { WireDialog } from "../dialog"
import WireSales from "../page"

export default function WireTiles() {
  return (
    <>
      <WireSales />
      <WireDialog title="지표 칸 고르기" submitLabel="저장">
        <Stack>
          <FlatRegion
            name="「기본으로」(머리 × 왼쪽)"
            basis="3장 · 2곳(얇음) · 명세 기본값"
            lines={1}
          />
          <FlatRegion
            name="고른 지표 — 줄마다 ⠿ 끌어 순서 · 위아래 단추 · 📌 고정 · 빼기"
            basis="더하기 · 빼기 5/9 · ⠿ 제목 왼쪽 2/3 · 고정 0(근거 없음 — REQ-24)"
            lines={4}
          />
          <FlatRegion
            name="더 고를 지표 — 줄마다 이름 · ⓘ 정의 · ⊕ 더하기"
            basis="22 Conjura 꼴 · 정의 ⓘ 이름 오른쪽 2/2 → 말풍선: 굵은 이름 · 설명 · 식 · 단위(식 · 단위 0/5 — REQ-32)"
            lines={4}
          />
        </Stack>
      </WireDialog>
    </>
  )
}
