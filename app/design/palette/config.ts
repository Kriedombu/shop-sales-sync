// 디자인 게이트 ⑤ 팔레트 판정 — 고른 시안 B(D-017)의 구조 위에 강조색 후보 3벌 × 밝음 · 어두움.
// 색은 scripts/palette-theme.mjs(앞에서 정한 색만 — 지어내지 않음). 여기서는 이름 · 출처만 적는다
import type { ThemeMode } from "kriedombu-ui"

export type PaletteId = "p1" | "p2" | "p3"

export const PALETTES: Record<
  PaletteId,
  { name: string; look: string; from: string }
> = {
  p1: {
    name: "팔레트 1",
    look: "잉크 — 검정 · 회색만(시안 B 그대로)",
    from: "G6 미색 #f9f8f4 · 잉크 #232323(D-016)",
  },
  p2: {
    name: "팔레트 2",
    look: "브랜드 노랑 — 강조 · 그래프가 노랑 계열",
    from: "앱 테마 D-005 씨앗 #f4a91e · 주 버튼 #2b1f04 + G6 미색",
  },
  p3: {
    name: "팔레트 3",
    look: "청록 — 강조 · 그래프가 청록",
    from: "시안 A G9 씨앗 #168092(D-016) + G6 미색",
  },
}

export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[]

/** 주소 한 칸 = 팔레트 + 모드(p1 · p1-dark …) */
export type PaletteView = { id: PaletteId; mode: ThemeMode }

export const VIEW_KEYS = PALETTE_IDS.flatMap((id) => [id, `${id}-dark`])

export function viewOf(key: string): PaletteView | null {
  const [id, dark] = key.split("-")
  if (!(id in PALETTES) || (dark !== undefined && dark !== "dark")) return null
  return { id: id as PaletteId, mode: dark ? "dark" : "light" }
}

export const viewKey = (v: PaletteView) =>
  v.mode === "dark" ? `${v.id}-dark` : v.id

export const paletteBase = (key: string) => `/design/palette/${key}`

export const viewName = (v: PaletteView) =>
  `${PALETTES[v.id].name} ${v.mode === "dark" ? "어두움" : "밝음"}`
