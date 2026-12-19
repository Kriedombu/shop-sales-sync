// SC-6 다시 연결 상태 견본(먼저 순서 8 · 8-G) — LAYOUT_PREVIEW=1일 때만. 실제 부품(ReconnectView · loading)에 견본 데이터
// 주소 /layout-preview/connections/reconnect?state= 기본(넣기 전) · ok(시험 연결 맞음 — 저장 켜짐) · auth(인증 거절)
// · unreachable(채널 서버에 닿지 못함) · rotated(새 비밀을 만들어 넣음) · failed(저장 실패) · file(파일 곳 — 다시 연결 없음)
// · notfound(거절) · error · loading · forbidden(조회자)
// 「비밀 다시 만들기」 확인 창은 실제 화면에서 눌러 연다(e2e)
import Loading from "@/app/(app)/connections/[id]/reconnect/loading"
import {
  ReconnectView,
  type ReconnectInitial,
} from "@/app/(app)/connections/[id]/reconnect/reconnect-view"
import { COPY } from "@/app/copy"
import { ID } from "../samples"

const conn = {
  id: ID,
  name: "모의몰 P · 브랜드 A1",
  sourceName: "모의몰 P",
  file: false,
  clientId: "tenant-a-mall-p-b1",
}
const SECRET = "9c1f0e7a3b2d4c5e"

export default async function ReconnectPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state } = await searchParams
  if (state === "loading") return <Loading />
  if (state === "notfound") return <ReconnectView viewer={false} conn={null} />
  if (state === "error")
    return <ReconnectView viewer={false} conn={{ error: true }} />
  if (state === "file")
    return <ReconnectView viewer={false} conn={{ ...conn, file: true }} />
  const initial: ReconnectInitial | undefined =
    state === "ok"
      ? { secret: SECRET, test: "ok" }
      : state === "auth"
        ? { secret: "wrong-secret", test: "auth" }
        : state === "unreachable"
          ? { secret: SECRET, test: "unreachable" }
          : state === "rotated"
            ? { secret: SECRET, rotated: true }
            : state === "failed"
              ? {
                  secret: SECRET,
                  test: "ok",
                  formError: COPY.screens.connections.reconnect.saveError,
                }
              : undefined
  return (
    <ReconnectView
      viewer={state === "forbidden"}
      conn={conn}
      initial={initial}
    />
  )
}
