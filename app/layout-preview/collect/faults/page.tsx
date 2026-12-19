// SC-5 사고 스위치 상태 견본(먼저 순서 8 · 8-F) — LAYOUT_PREVIEW=1일 때만. 실제 부품(FaultsView · FaultBand)에 견본 데이터
// 주소 /layout-preview/collect/faults?state= 기본(켜짐 둘) · off(모두 꺼짐 — 「모두 끄기」 비활성) · loading · error(모의 서버에 닿지 못함)
// · success(켠 뒤 알림) · forbidden(조회자) · band(모든 화면 위 띠 — 실제 셸 부품)
// 명세 상태 표의 빈 · 데모 상태는 「—」(곳 × 사고 표는 늘 있음 · 곳 · 사고는 정해진 여섯 × 열둘)
import Loading from "@/app/(app)/collect/faults/loading"
import { FaultsView } from "@/app/(app)/collect/faults/faults-view"
import { FaultBand } from "@/app/(app)/shell"
import { COPY } from "@/app/copy"
import type { FaultOn } from "@/lib/ops/faults"

const F = COPY.screens.faults

export default async function FaultsPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  if (state === "error") return <FaultsView data={{ error: true }} />
  if (state === "forbidden") return <FaultsView data={{ viewer: true }} />
  const at = Date.parse(new Date().toISOString())
  const after = (min: number) => new Date(at + min * 60_000).toISOString()
  const on: FaultOn[] =
    state === "off"
      ? []
      : [
          { source: "mall-p", fault: "expire_token", until: after(24) },
          { source: "ad-g", fault: "rate_limit", until: after(7) },
        ]
  const data = { on, now: new Date(at).toISOString() }
  if (state === "band")
    return (
      <>
        <FaultBand until={on.map((f) => f.until)} now={data.now} pathname="/" />
        <FaultsView data={data} />
      </>
    )
  return (
    <FaultsView
      data={data}
      notice={
        state === "success"
          ? {
              tone: "success",
              title: F.setOn,
              description: F.what("모의몰 P", "F01 인증 만료"),
            }
          : undefined
      }
    />
  )
}
