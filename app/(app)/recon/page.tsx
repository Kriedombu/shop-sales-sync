// SC-11 입금 대조(docs/spec/screens.md SC-11 – SC-11.3 · 시안 W13 ReconListSian · 뒤 순서 13-E) — 관리자 · 조회자(보기만)
// 목록(요약 띠 · 상태 탭 · 거르기 · 20줄씩)과 ?case= 서랍(SC-11.1 — ?step=resolve 처리 덩이 · ?step=link 이어 붙이기)을 따로 읽어
// 못 읽은 칸만 다시 시도. 다른 고객사의 건 · 없는 건은 같은 「찾을 수 없음」(E57)
import { requireSession } from "@/lib/auth/guard"
import {
  linkCandidates,
  listRecon,
  readCase,
  reconQueryOf,
  type LinkCandidate,
  type ReconCase,
} from "@/lib/data/recon"
import { kstToday } from "@/lib/sales/query"
import { ReconView } from "./recon-view"

export const dynamic = "force-dynamic"

type Session = Awaited<ReturnType<typeof requireSession>>

export type DrawerCase =
  | { data: ReconCase; candidates: LinkCandidate[] | null }
  | { notFound: true }
  | { loadError: true }

const LINKABLE = ["missing", "no_statement"]

/** 주소의 ?case= → 서랍 내용(이어 붙이기 단계면 후보도 · 조회자는 후보를 읽지 않음) */
async function drawerCase(
  s: Session,
  id: string | null,
  step: string | null,
  today: string,
): Promise<DrawerCase | null> {
  if (!id) return null
  try {
    const c = await readCase(s, id, today)
    if (!c) return { notFound: true }
    const candidates =
      step === "link" &&
      s.role === "admin" &&
      !c.resolved &&
      LINKABLE.includes(c.status)
        ? await linkCandidates(s, c)
        : null
    return { data: c, candidates }
  } catch (e) {
    console.error("대조 건 읽기 실패", (e as { name?: string })?.name)
    return { loadError: true }
  }
}

export default async function ReconPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const s = await requireSession("/recon")
  const today = kstToday()
  const { rejected, ...query } = reconQueryOf(await searchParams, today)
  const [page, drawer] = await Promise.all([
    listRecon(s, query).catch((e: unknown): { error: true } => {
      console.error("입금 대조 읽기 실패", (e as { name?: string })?.name)
      return { error: true }
    }),
    drawerCase(s, query.case, query.step, today),
  ])
  return (
    <ReconView
      page={page}
      query={query}
      rejected={rejected}
      today={today}
      role={s.role}
      drawer={drawer}
    />
  )
}
