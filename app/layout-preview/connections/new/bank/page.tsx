// SC-6.7 통장 연결 상태 견본(뒤 순서 13-E · 상태 대조 T-45) — LAYOUT_PREVIEW=1일 때만. 실제 부품(BankView · 연결 추가 loading)에 견본
// 주소 /layout-preview/connections/new/bank?state= 기본(② 은행 고르기) · none(찾는 은행 없음) · unavailable(데모에서 쓸 수 없는 은행)
// · noaccount(은행 계정 없음) · error(은행 계정을 못 읽음) · lost(인증이 풀림) · loading · forbidden(조회자)
// ③ 로그인 창: auth(새 비밀을 받는 중) · auth-filled · auth-pending · auth-rejected · auth-unreachable
// ④ 계좌 · 기간: accounts · accounts-invalid(계좌 안 고름) · accounts-none · accounts-many(계좌 8) · accounts-pending · accounts-failed
import {
  BankView,
  type Account,
  type BankSample,
} from "@/app/(app)/connections/new/bank/bank-view"
import Loading from "@/app/(app)/connections/new/loading"
import { COPY } from "@/app/copy"

const B = COPY.screens.connections.addFlow.bank
const TODAY = "2026-12-22"
const ACCOUNT_ID = "5b1e7c20-0000-4000-8000-00000000b001"

const TWO: Account[] = [
  { id: "4097", nickname: "정산 받는 통장", masked: "110-***-**4097" },
  { id: "1182", nickname: "운영비 통장", masked: "110-***-**1182" },
]
const EIGHT: Account[] = [
  ...TWO,
  ...["2210", "3345", "5871", "6402", "7719", "8853"].map((id, i) => ({
    id,
    nickname: `브랜드 A${(i % 2) + 1} 수납 통장 ${i + 1}`,
    masked: `110-***-**${id}`,
  })),
]

const SAMPLES: Record<string, BankSample> = {
  none: { query: "모의은행 Z" },
  lost: { lost: true },
  auth: { auth: "filling" },
  "auth-filled": { auth: "filled" },
  "auth-pending": { auth: "pending" },
  "auth-rejected": { auth: "rejected" },
  "auth-unreachable": { auth: "unreachable" },
  accounts: { accounts: { items: TWO } },
  "accounts-invalid": {
    accounts: { items: TWO, picked: [], errors: { accounts: true } },
  },
  "accounts-none": { accounts: { items: [], picked: [] } },
  "accounts-many": { accounts: { items: EIGHT, picked: ["4097", "2210"] } },
  "accounts-pending": { accounts: { items: TWO, pending: true } },
  "accounts-failed": {
    accounts: { items: TWO, failed: B.accounts.failedHelp },
  },
}

export default async function BankPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state = "" } = await searchParams
  if (state === "loading") return <Loading />
  const sample = SAMPLES[state]
  return (
    <BankView
      viewer={state === "forbidden"}
      accountId={
        state === "error"
          ? { error: true }
          : state === "noaccount"
            ? null
            : ACCOUNT_ID
      }
      today={TODAY}
      auth={state.startsWith("auth")}
      unavailable={state === "unavailable"}
      {...(sample ? { sample } : {})}
    />
  )
}
