// R-369(블랙박스 10회차) — 디자인 시스템 부품을 그 부품이 정한 쓰임 밖에 써 부품의 기본 글이 화면과 맞지 않던 꼴
// - 이상 감지 % · 자동 멈춤 횟수 칸에 주문 수량 부품(QuantityField)을 써 고침 · 낭독 글이 「최대 주문 수량 500묶음에 맞춰 …」
// - 이 앱에는 주문 수량 · 장바구니 · 견적이 없다 → 부품 명세(summary)가 그 쓰임을 적은 부품은 화면(app/ — 시안 기록 app/design 뺌)이 가져오지 않는다
// 같은 묶음: 화면이 날 값(고객사 ID 「a」)을 그대로 그려 다른 화면의 이름(「고객사 A」)과 다름
import { readFileSync } from "node:fs"
import { execSync } from "node:child_process"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const root = join(import.meta.dirname, "../..")
const read = (/** @type {string} */ p) => readFileSync(join(root, p), "utf8")
const screens = execSync("git ls-files 'app/**/*.tsx' 'app/**/*.ts'", {
  cwd: root,
  encoding: "utf8",
})
  .trim()
  .split("\n")
  .filter((f) => !f.startsWith("app/design/"))

/** @type {{ components: Record<string, { name: string, summary?: string }> }} */
const manifest = JSON.parse(
  read("node_modules/kriedombu-ui/dist/manifest/index.json"),
)
const OFF_DOMAIN = /주문 수량|장바구니|견적/

describe("R-369 디자인 시스템 부품은 정한 쓰임 안에서", () => {
  const banned = Object.values(manifest.components)
    .filter((c) => OFF_DOMAIN.test(c.summary ?? ""))
    .map((c) => c.name)
  it("명세가 주문 수량 · 장바구니 · 견적용이라 적은 부품을 찾음(QuantityField 포함 — 빈 통과 막기)", () => {
    expect(banned).toContain("QuantityField")
  })
  it("화면 파일이 그 부품을 가져오지 않음 — 자유로운 수는 AmountInput", () => {
    const hits = screens.flatMap((f) => {
      const src = read(f)
      const imp = [
        ...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*"kriedombu-ui"/g),
      ]
        .flatMap((m) => m[1].split(","))
        .map((s) => s.trim().replace(/^type\s+/, ""))
      return banned.filter((b) => imp.includes(b)).map((b) => `${f}: ${b}`)
    })
    expect(hits).toEqual([])
  })
  it("화면 칸이 고객사 ID를 날 것으로 그리지 않음 — COPY.frame.tenant(「고객사 A」)", () => {
    const hits = screens.filter((f) =>
      /cell: \(\w+\) => \w+\.tenant\b/.test(read(f)),
    )
    expect(hits).toEqual([])
    expect(read("app/(app)/collect/jobs/[id]/events-view.tsx")).toContain(
      "cell: (r) => COPY.frame.tenant(r.tenant)",
    )
  })
})
