// SC-6.7 통장 연결(docs/spec/screens.md SC-6.7 · 시안 W13 BankPickSian · BankAuthSian · BankAccountsSian · 결정 D-048)
// ② 은행 고르기 → ③ 빠른조회 로그인(가운데 창 · 주소 ?step=auth — 데모는 모의 곳이 새 비밀을 주어 칸을 채움 J-26) → ④ 계좌 · 기간 → 연결 목록
// 데모는 모의은행 K 계정 하나(시드가 만듦) — 다른 은행은 「데모에서 쓸 수 없음」(?unavailable=1)
import { requireSession } from "@/lib/auth/guard"
import { bankAccountId } from "@/lib/data/connections"
import { kstToday } from "@/lib/sales/query"
import { BankView } from "./bank-view"

export const dynamic = "force-dynamic"

export default async function BankConnectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const s = await requireSession("/connections/new/bank")
  const sp = await searchParams
  let accountId: string | null | { error: true }
  try {
    accountId = await bankAccountId(s)
  } catch (e) {
    console.error("은행 계정 읽기 실패", (e as { name?: string })?.name)
    accountId = { error: true }
  }
  return (
    <BankView
      viewer={s.role !== "admin"}
      accountId={accountId}
      today={kstToday()}
      auth={sp.step === "auth"}
      unavailable={sp.unavailable === "1"}
    />
  )
}
