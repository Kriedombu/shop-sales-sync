// SC-11 입금 대조 · SC-11.1 – SC-11.3 상태 견본(뒤 순서 13-E · 상태 대조 T-45) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/recon)과 같은 부품(ReconView · CaseDrawer · loading.tsx)에 견본 데이터(./samples.ts)를 넣는다
// 주소 /layout-preview/recon?state= 기본(안 맞음 7줄) · empty(아직 입금 없음) · filtered(거르기에 맞는 건 없음) · loading · error
// · many(64건 · 쪽 넘김) · long · rejected(90일 넘음) · forbidden(조회자)
// 서랍은 &drawer= diff · missing · manual(사람 짝 셋 · 줄 12) · resolved · resolved-done · notfound · error
// · resolve · resolve-pending · resolve-invalid · resolve-failed · resolve-long · undo · undo-pending · undo-error · undo-conflict · undo-done
// · link(둘 골라 0) · link-one(차액 남음) · link-pending · link-failed · link-empty · link-many(12 · 10건 고름) · link-missing(입금 하나) · link-done
import Loading from "@/app/(app)/recon/loading"
import { ReconView } from "@/app/(app)/recon/recon-view"
import { presetRange, type ReconQuery } from "@/lib/data/recon-query"
import { TODAY, drawerSample, reconSample } from "./samples"

export default async function ReconPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; drawer?: string }>
}) {
  const { state, drawer } = await searchParams
  if (state === "loading") return <Loading />
  const [from, to] = presetRange("d30", TODAY)
  const d = drawerSample(drawer)
  const query: ReconQuery = {
    tab: "mismatch",
    from,
    to,
    preset: "d30",
    source: null,
    brand: null,
    kind: state === "filtered" ? "duplicate" : null,
    page: 1,
    case:
      d?.drawer && "data" in d.drawer
        ? d.drawer.data.id
        : d
          ? "not-a-case"
          : null,
    step: d?.step ?? null,
  }
  return (
    <ReconView
      page={state === "error" ? { error: true } : reconSample(state)}
      query={query}
      rejected={
        state === "rejected" ? { from: "2026-06-01", to: "2026-12-22" } : null
      }
      today={TODAY}
      role={state === "forbidden" ? "viewer" : "admin"}
      drawer={d?.drawer ?? null}
      {...(d?.sample ? { sample: d.sample } : {})}
    />
  )
}
