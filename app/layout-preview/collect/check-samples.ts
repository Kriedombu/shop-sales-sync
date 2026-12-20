// 「확인 필요」 견본 줄 — 확인 필요 견본(checks/page.tsx)과 SC-3 전체 견본(runs/page.tsx ?state=full · D-020 다시 견주기)이 함께 쓴다
import { checkRow } from "@/lib/data/checks"

const AT = (min: number) =>
  new Date(Date.parse("2026-12-18T23:15:00Z") - min * 60000)

export type Raw = Parameters<typeof checkRow>[0]
export const conflict = (
  id: number,
  o: Partial<Raw> & { source: string; brand: string; external_id: string },
): Raw => ({
  kind: "conflict",
  id: String(id),
  at: AT(id * 7),
  rule: "same_revision",
  current_won: "48900",
  incoming_won: "52300",
  revision: 2,
  revised_at: null,
  gap: null,
  acked_at: null,
  acked_by: null,
  ...o,
})
export const gap = (id: number, source: string, brand: string): Raw => ({
  kind: "gap",
  id: String(id),
  at: AT(id * 7),
  source,
  brand,
  external_id: null,
  rule: null,
  current_won: null,
  incoming_won: null,
  revision: null,
  revised_at: null,
  gap: {
    from: "2026-12-09",
    to: "2026-12-17",
    first_total: 412,
    last_total: 382,
  },
  acked_at: null,
  acked_by: null,
})

export const BASE: Raw[] = [
  conflict(1, {
    source: "모의몰 P",
    brand: "브랜드 A1",
    external_id: "261216-0012",
  }),
  gap(2, "모의몰 O", "브랜드 A2"),
  conflict(3, {
    source: "모의몰 C",
    brand: "브랜드 A1",
    external_id: "70412",
    rule: "same_revised_at",
    revision: null,
    revised_at: new Date("2026-12-17T02:14:09Z"),
    current_won: "129000",
    incoming_won: "119000",
  }),
  conflict(4, {
    source: "매체 M",
    brand: "브랜드 A2",
    external_id: "2026-12-15|M1-08",
    current_won: "432600",
    incoming_won: "495500",
    revision: 3,
    acked_at: new Date("2026-12-18T23:40:00Z"),
    acked_by: "김운영",
  }),
]
