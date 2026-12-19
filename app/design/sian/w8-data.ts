// W8 시안 견본 데이터 — 모두 지어낸 데모 값(가상 곳 · 가상 브랜드)
import type { Tone } from "./data"

/** 연결 추가 — 곳 타일(SC-6.1 · 갈래 넷) */
export type SourceKind = "sales" | "ad" | "file"
export const SOURCE_KIND_NAME: Record<SourceKind, string> = {
  sales: "판매 채널",
  ad: "광고 매체",
  file: "파일로 넣는 곳",
}
export const SOURCES: {
  id: string
  name: string
  kind: SourceKind
  note: string
  connected: number
}[] = [
  {
    id: "p",
    name: "모의몰 P",
    kind: "sales",
    note: "주문 · 상품 · 정산",
    connected: 2,
  },
  {
    id: "o",
    name: "모의몰 O",
    kind: "sales",
    note: "주문 · 정산일 기준",
    connected: 1,
  },
  {
    id: "l",
    name: "모의몰 L",
    kind: "sales",
    note: "주문 · 취소",
    connected: 0,
  },
  {
    id: "g",
    name: "매체 G",
    kind: "ad",
    note: "광고비 · 노출 · 클릭(UTC 날짜)",
    connected: 1,
  },
  { id: "m", name: "매체 M", kind: "ad", note: "광고비 · 전환", connected: 0 },
  {
    id: "k",
    name: "매체 K",
    kind: "ad",
    note: "광고비 · 캠페인",
    connected: 0,
  },
  {
    id: "store",
    name: "오프라인 매장",
    kind: "file",
    note: "매출 CSV · 엑셀",
    connected: 1,
  },
  {
    id: "event",
    name: "행사 · 팝업",
    kind: "file",
    note: "매출 손 입력",
    connected: 0,
  },
]

/** 파일 올리기 — 머리 확인(SC-6.5 · W8-12 1안) */
export const UPLOAD_HEADERS: {
  source: string
  target: string
  ok: boolean
  note?: string
}[] = [
  { source: "날짜", target: "날짜(YYYY-MM-DD)", ok: true },
  { source: "매장", target: "줄 키(매장 이름)", ok: true },
  { source: "매출액", target: "금액(원 · 부가세 포함)", ok: true },
  { source: "주문수", target: "주문 수", ok: true },
  {
    source: "비고",
    target: "—",
    ok: false,
    note: "정한 머리가 아니라 넣지 않습니다",
  },
]

export const UPLOAD_PREVIEW = [
  {
    line: 2,
    date: "2026-12-14",
    key: "성수 매장",
    amount: "1,284,000",
    orders: "41",
  },
  {
    line: 3,
    date: "2026-12-14",
    key: "판교 매장",
    amount: "932,500",
    orders: "29",
  },
  {
    line: 4,
    date: "2026-12-15",
    key: "성수 매장",
    amount: "1,410,000",
    orders: "44",
  },
  { line: 5, date: "2026-12-15", key: "판교 매장", amount: "—", orders: "31" },
  {
    line: 6,
    date: "2026-12-32",
    key: "성수 매장",
    amount: "1,022,000",
    orders: "36",
  },
]

/** 기본 상태 — 틀린 줄이 없는 파일 */
export const UPLOAD_PREVIEW_OK = UPLOAD_PREVIEW.map((r) =>
  r.line === 5
    ? { ...r, amount: "961,000" }
    : r.line === 6
      ? { ...r, date: "2026-12-16" }
      : r,
)

export const UPLOAD_ERRORS = [
  { line: 5, column: "매출액", reason: "비어 있습니다 — 0이면 0을 적으세요" },
  { line: 6, column: "날짜", reason: "없는 날짜입니다(2026-12-32)" },
]

/** 손 입력 — 줄 넣는 표(SC-6.6) */
export const MANUAL_ROWS = [
  {
    id: "r1",
    date: "2026-12-13",
    key: "성수 팝업",
    amount: "2,340,000",
    orders: "88",
  },
  {
    id: "r2",
    date: "2026-12-14",
    key: "성수 팝업",
    amount: "2,105,000",
    orders: "79",
  },
  { id: "r3", date: "", key: "", amount: "", orders: "" },
]

/** 사건 줄(SC-4.1 · 추적 칸 아홉 — 명세 상태 표) */
export type JobEvent = {
  id: string
  at: string
  kind: string
  tone: Tone
  message: string
  page?: string
  recovered?: string
}
export const EVENTS: JobEvent[] = [
  {
    id: "e1",
    at: "12.18 18:00:02",
    kind: "맡음",
    tone: "info",
    message: "일꾼 w-2가 작업을 맡았습니다(임대 60초)",
  },
  {
    id: "e2",
    at: "12.18 18:00:03",
    kind: "페이지 받음",
    tone: "success",
    message: "주문 100건",
    page: "1",
  },
  {
    id: "e3",
    at: "12.18 18:00:05",
    kind: "페이지 받음",
    tone: "success",
    message: "주문 100건",
    page: "2",
  },
  {
    id: "e4",
    at: "12.18 18:00:07",
    kind: "다시 시도",
    tone: "warning",
    message: "429 요청 한도 — 8초 뒤 다시(1/4)",
    page: "3",
    recovered: "12.18 18:00:16",
  },
  {
    id: "e5",
    at: "12.18 18:00:16",
    kind: "페이지 받음",
    tone: "success",
    message: "주문 87건",
    page: "3",
  },
  {
    id: "e6",
    at: "12.18 18:00:18",
    kind: "인증 거절",
    tone: "danger",
    message: "401 — 토큰이 만료되었습니다. 연결 화면에서 다시 연결하세요",
    page: "4",
  },
  {
    id: "e7",
    at: "12.18 18:00:18",
    kind: "끝내 실패",
    tone: "danger",
    message: "인증 거절이 4번 되풀이되어 멈췄습니다 — 재개 지점 페이지 4",
  },
]
export const EVENTS_TOTAL = 138
export const EVENTS_50: JobEvent[] = Array.from({ length: 50 }, (_, i) => ({
  id: `m${i}`,
  at: `12.18 18:${String(Math.floor(i / 2)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
  kind: "페이지 받음",
  tone: "success",
  message: `주문 ${100 - (i % 13)}건`,
  page: String(i + 1),
}))

/** 사고 스위치(SC-5) */
export const FAULTS: {
  id: string
  source: string
  fault: string
  on: boolean
  left?: string
}[] = [
  {
    id: "f1",
    source: "모의몰 P",
    fault: "요청 한도(429)를 자주 돌려줌",
    on: true,
    left: "27분 남음",
  },
  { id: "f2", source: "모의몰 P", fault: "인증을 거절함(401)", on: false },
  { id: "f3", source: "모의몰 O", fault: "응답이 느림(5초)", on: false },
  { id: "f4", source: "모의몰 L", fault: "페이지 중간에 끊김", on: false },
  {
    id: "f5",
    source: "매체 G",
    fault: "집계 중인 날을 돌려줌(partial)",
    on: true,
    left: "12분 남음",
  },
  { id: "f6", source: "매체 G", fault: "서버 오류(500)", on: false },
]

/** 알림함(SC-8.1) */
export type Note = {
  id: string
  kind: string
  title: string
  at: string
  unread: boolean
  tone?: "warning" | "danger"
}
export const NOTES: Note[] = [
  {
    id: "n1",
    kind: "끝내 실패",
    title: "모의몰 L · 브랜드 A2 — 인증이 4번 거절되어 멈췄습니다",
    at: "12.18 18:00",
    unread: true,
    tone: "danger",
  },
  {
    id: "n2",
    kind: "이상 감지",
    title: "브랜드 A1 매출이 앞 7일 평균보다 34% 줄었습니다(12.17)",
    at: "12.18 06:05",
    unread: true,
    tone: "warning",
  },
  {
    id: "n3",
    kind: "저절로 멈춤",
    title: "매체 K · 브랜드 A2 — 연속 3번 끝내 실패해 저절로 멈췄습니다",
    at: "12.17 18:04",
    unread: true,
    tone: "danger",
  },
  {
    id: "n4",
    kind: "정기 보고",
    title: "어제 보고 — 매출 13억 1,240만 원 · 광고비 1억 8,320만 원",
    at: "12.17 09:00",
    unread: false,
  },
  {
    id: "n5",
    kind: "정기 보고",
    title: "지난주 보고(2026-W50) — 매출 91억 5,900만 원",
    at: "12.15 09:00",
    unread: false,
  },
]
export const NOTES_TOTAL = 87

/** 모의 수신함(SC-8.2) */
export type Hook = {
  id: string
  kind: string
  title: string
  at: string
  key: string
}
export const HOOKS: Hook[] = [
  {
    id: "h1",
    kind: "failed",
    title: "끝내 실패 — 모의몰 L · 브랜드 A2",
    at: "12.18 18:00:21",
    key: "failed:run-1218-18:job-l-a2",
  },
  {
    id: "h2",
    kind: "anomaly",
    title: "이상 감지 — 브랜드 A1 매출 -34%",
    at: "12.18 06:05:09",
    key: "anomaly:2026-12-17:brand-a1:sales",
  },
  {
    id: "h3",
    kind: "report_daily",
    title: "어제 보고 — 12.17",
    at: "12.18 09:00:02",
    key: "report_daily:2026-12-17",
  },
  {
    id: "h4",
    kind: "report_weekly",
    title: "지난주 보고 — 2026-W50",
    at: "12.15 09:00:03",
    key: "report_weekly:2026-W50",
  },
]
export const HOOK_BODY = `{
  "type": "failed",
  "tenant": "a",
  "occurred_at": "2026-12-18T09:00:18Z",
  "source": "모의몰 L",
  "brand": "브랜드 A2",
  "job_id": "job-l-a2",
  "reason": "auth_invalid",
  "message": "인증이 4번 거절되어 멈췄습니다"
}`
export const LONG_HOOK_BODY = `{
  "type": "failed",
  "tenant": "a",
  "occurred_at": "2026-12-18T09:00:18Z",
  "source": "모의몰 L — 브랜드 A2 공식 스토어(해외 직구 전용관 · 정기 구독관 포함)",
  "job_id": "run-20261218-101240-manual-8f3c2a91-4b7e-4d0f-9a1c-2e6b5d7f8a90-retry-0003",
  "message": "인증이 4번 거절되어 멈췄습니다. 연결 화면에서 다시 연결한 뒤 다시 돌리세요. 같은 거절이 되풀이되면 곳의 관리 화면에서 앱 권한이 꺼졌는지 확인하세요."
}`
export const HOOKS_TOTAL = 50

/** 지표 칸(SC-2.2) — 이름은 SC-2 시안의 칸 이름 */
export const TILE_CHOICES = [
  { id: "sales", label: "매출", on: true },
  { id: "orders", label: "주문 수", on: true },
  { id: "aov", label: "객단가", on: true },
  { id: "ad", label: "광고비", on: true },
  { id: "roas", label: "광고 대비 매출(우리 집계)", on: true },
  { id: "profit", label: "간이 손익", on: true },
  { id: "margin", label: "간이 이익률", on: true },
  { id: "target", label: "목표 대비", on: true },
  { id: "roas_media", label: "매체 보고 광고 대비 매출", on: false },
  { id: "cancel", label: "취소 금액", on: false },
]

export const TILE_DEFS = [
  {
    label: "매출",
    value:
      "결제 완료 금액 − 취소 · 반품 금액(부가세 포함) · 판매 채널 주문 날짜 기준",
  },
  {
    label: "광고 대비 매출(우리 집계)",
    value:
      "매출 ÷ 광고비 — 매체가 보고한 전환 매출이 아니라 우리가 받은 주문으로 셈",
  },
  {
    label: "간이 손익",
    value:
      "매출 − 판매 수수료 − 원가 − 배송비 − 광고비(넣은 비용만 · 넣지 않은 비용은 빠짐)",
  },
]
