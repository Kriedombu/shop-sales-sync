// SC-9 멤버 · 역할의 상태 견본(먼저 순서 7-F · 그림 판정용) — LAYOUT_PREVIEW=1일 때만 열린다.
// 실제 화면(app/(app)/settings/members/page.tsx)과 같은 부품(MembersView · MembersLoading)에 견본 데이터를 넣는다. 이름은 지어낸 것
// 주소 /layout-preview/settings/members?state=(없음 · loading · error · forbidden · many · long · rejected · success · invite)
// 빈 상태는 없다(체험 계정 둘이 늘 있음 — 명세 표). 거절의 세션 만료는 실제 화면이 로그인으로 넘긴다(test/e2e)
import {
  MembersLoading,
  MembersView,
  type MembersSeed,
} from "@/app/(app)/settings/members/members-view"
import type {
  InviteView,
  MembersViewData,
  MemberView,
} from "@/lib/settings/view"

const PATH = "/layout-preview/settings/members"
const LONG_NAME =
  "물류 · 정산 담당 문가람(고객사 A 온라인 사업부 운영팀 · 위탁 판매 채널 정산 겸 재고 관리)"

const BASE: MemberView[] = [
  {
    id: "demo-a",
    name: "고객사 A 운영 담당자",
    role: "admin",
    kind: "demo",
    seen: "오늘 14:02",
  },
  {
    id: "inv-1",
    name: "재무 담당 한서윤",
    role: "admin",
    kind: "invited",
    seen: "어제 18:40",
  },
  {
    id: "demo-a-viewer",
    name: "고객사 A 조회 담당자",
    role: "viewer",
    kind: "demo",
    seen: "12월 17일 09:12",
  },
  {
    id: "inv-2",
    name: "마케팅 담당 오지훈",
    role: "viewer",
    kind: "invited",
    seen: null,
  },
]
const PENDING: InviteView[] = [
  {
    id: "p1",
    name: "물류 담당 문가람",
    role: "viewer",
    by: "고객사 A 운영 담당자",
    until: "12월 24일",
    expired: false,
  },
  {
    id: "p2",
    name: "외부 대행사 담당",
    role: "viewer",
    by: "재무 담당 한서윤",
    until: "12월 12일",
    expired: true,
  },
]

function sample(state: string): MembersViewData {
  const many = state === "many"
  const long = state === "long"
  const rows: MemberView[] = many
    ? Array.from({ length: 20 }, (_, i) => ({
        ...BASE[i % 4],
        id: `m${i}`,
        name:
          i < 4 ? BASE[i].name : `운영 멤버 ${String(i + 1).padStart(2, "0")}`,
        kind: i < 4 ? BASE[i].kind : "invited",
      }))
    : BASE.map((m) =>
        long && m.id === "inv-2" ? { ...m, name: LONG_NAME } : m,
      )
  // 거절 견본: 마지막 관리자를 바꾸려 함 — 체험 관리자가 빠진 뒤라고 보고 첫 초대 멤버(한서윤)가 대상
  return {
    today: "2026-12-19",
    role: state === "forbidden" ? "viewer" : "admin",
    me: "demo-a",
    page: 1,
    q: "",
    roleFilter: null,
    total: many ? 47 : rows.length,
    members:
      state === "error"
        ? { ok: false }
        : { ok: true, data: { rows, total: many ? 47 : rows.length } },
    invites: state === "error" ? { ok: false } : { ok: true, data: PENDING },
  }
}

export default async function MembersPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state = "" } = await searchParams
  if (state === "loading") return <MembersLoading />
  const seed: MembersSeed | undefined =
    state === "rejected" || state === "success" || state === "invite"
      ? state
      : undefined
  return (
    <MembersView
      key={state}
      data={sample(state)}
      tenantName="고객사 A"
      path={PATH}
      seed={seed}
    />
  )
}
