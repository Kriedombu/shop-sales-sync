// 루트 레이아웃 · 루트 오류 화면이 함께 쓰는 테마 설정 — 색 · 모서리는 만든 파일(theme.gen.ts)에서만
import { THEME_COLORS, THEME_RADIUS } from "./theme.gen"

export const THEME = {
  storageKey: "sss-theme",
  colors: THEME_COLORS,
}
export const RADIUS = THEME_RADIUS
