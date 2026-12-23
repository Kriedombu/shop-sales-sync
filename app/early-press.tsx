// React가 실리기 전의 누름을 붙잡아 수화 뒤 다시 누르는 인라인 스크립트 — 내용과 까닭은 lib/client/early-press.mjs(C7 · R-319)
import { EARLY_PRESS } from "@/lib/client/early-press.mjs"

export function EarlyPress() {
  return <script dangerouslySetInnerHTML={{ __html: EARLY_PRESS }} />
}
