// 디자인 게이트 ④ 시안 — 시안 대장(docs/시안-대장.md)에서 추천 대기로 고른 3벌(결정 D-016).
// 화면 구조는 승인한 와이어프레임(D-015) 그대로이고, 시안마다 바꾸는 것은 kriedombu-ui 테마 · 밀도 · 모서리 · 표 꼴뿐이다.
// 색은 scripts/sian-theme.mjs(레퍼런스 그림에서 뽑은 값) — 여기서는 이름만 고른다
import type { Density, Radius, ThemeMode } from "kriedombu-ui"

export type SianId = "a" | "b" | "c"

export type Sian = {
  id: SianId
  name: string
  /** 대장 번호와 한 줄 모양 */
  ref: string
  density: Density
  radius: Radius
  mode: ThemeMode
  /** 표 꼴 — 카드로 나눈 레퍼런스는 card, 평면 + 선은 flush */
  table: "card" | "flush"
}

export const SIANS: Record<SianId, Sian> = {
  a: {
    id: "a",
    name: "시안 A",
    ref: "G9 — 흰 바탕 · 청록 · 카드",
    density: "regular",
    radius: "base",
    mode: "light",
    table: "card",
  },
  b: {
    id: "b",
    name: "시안 B",
    ref: "G6 — 미색 바탕 · 검정 · 평면 · 빽빽 · 그래프만 흰 카드(D-017)",
    density: "compact",
    radius: "base",
    mode: "light",
    table: "flush",
  },
  c: {
    id: "c",
    name: "시안 C",
    ref: "G12 — 어두운 바탕 · 초록 · 빽빽",
    density: "compact",
    radius: "base",
    mode: "dark",
    table: "card",
  },
}

export const SIAN_IDS = Object.keys(SIANS) as SianId[]

export const isSianId = (v: string): v is SianId => v in SIANS

export const sianBase = (id: SianId) => `/design/sian/${id}`
