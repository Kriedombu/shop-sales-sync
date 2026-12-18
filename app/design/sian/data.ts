// 시안 견본 데이터 — 화면 모양을 보려고 만든 숫자다(실제 수집 결과 아님).
// 채널 · 매체 이름은 공개 레포 규칙대로 「모의몰 P」 · 「매체 G」 꼴(실제 상표 없음). 긴 이름 · 큰 수 · 0 · 실패를 일부러 섞는다
import { dateText } from "kriedombu-ui"

export type Tone = "success" | "warning" | "danger" | "info" | "neutral"
export type State = "ok" | "wait" | "fail" | "partial" | "running"

export const STATE_LABEL: Record<State, { tone: Tone; label: string }> = {
  ok: { tone: "success", label: "정상" },
  partial: { tone: "warning", label: "일부만 성공" },
  wait: { tone: "warning", label: "재시도 대기" },
  fail: { tone: "danger", label: "끝내 실패" },
  running: { tone: "info", label: "도는 중" },
}

export const PERIOD = { from: "2026-12-11", to: "2026-12-17" }

export const KPIS = [
  {
    id: "sales",
    label: "매출",
    value: 1_429_726_900,
    delta: "▲ 8.4% 지난 7일보다",
  },
  {
    id: "spend",
    label: "광고비",
    value: 59_205_330,
    delta: "▲ 3.1% 지난 7일보다",
  },
  {
    id: "roas",
    label: "광고 대비 매출",
    text: "24.15배",
    delta: "▲ 1.2배 지난 7일보다",
  },
  {
    id: "simple",
    label: "간이 손익",
    value: 1_370_521_570,
    delta: "▲ 8.6% 지난 7일보다",
  },
  { id: "net", label: "순이익", value: 182_404_100, delta: "▼ 2.3%" },
  { id: "contrib", label: "공헌이익", value: 311_870_500, delta: "▲ 4.0%" },
  {
    id: "breakeven",
    label: "손익분기 광고 대비 매출",
    text: "3.82배",
    delta: "지금 24.15배 — 넘음",
  },
  {
    id: "goal",
    label: "목표 대비",
    text: "86%",
    delta: "월 목표 16.6억 원 중",
  },
] as const

export const DAYS = [
  ["12.11", 1180],
  ["12.12", 1322],
  ["12.13", 1490],
  ["12.14", 1201],
  ["12.15", 1388],
  ["12.16", 1460],
  ["12.17", 1430],
].map(([label, v]) => ({ label: String(label), value: Number(v) * 1_000_000 }))

export const CHANNELS = [
  {
    id: "p",
    name: "모의몰 P",
    sales: "528,450,000원",
    orders: "5,284",
    spend: "21,402,000원",
    roas: "24.69배",
    asOf: "12.17 23:59",
    state: "ok" as State,
  },
  {
    id: "c",
    name: "모의몰 C",
    sales: "397,320,500원",
    orders: "3,973",
    spend: "18,004,000원",
    roas: "22.07배",
    asOf: "12.17 23:59",
    state: "ok" as State,
  },
  {
    id: "o",
    name: "모의몰 O(정산일 기준 — 주문 시각을 주지 않음)",
    sales: "503,948,000원",
    orders: "4,040",
    spend: "19,799,330원",
    roas: "25.45배",
    asOf: "12.16 정산",
    state: "wait" as State,
  },
  {
    id: "l",
    name: "모의몰 L",
    sales: "8,400원",
    orders: "1",
    spend: "0원",
    roas: "—",
    asOf: "12.15 18:09",
    state: "fail" as State,
  },
]

export const MEDIA = [
  {
    id: "g",
    name: "매체 G(UTC 날짜)",
    spend: "38,201,330원",
    imp: "4,820,113",
    clicks: "61,204",
    reported: "4.10배",
    provisional: true,
    state: "ok" as State,
  },
  {
    id: "m",
    name: "매체 M",
    spend: "21,004,000원",
    imp: "2,104,882",
    clicks: "30,118",
    reported: "3.42배",
    provisional: false,
    state: "ok" as State,
  },
  {
    id: "k",
    name: "매체 K",
    spend: "0원",
    imp: "0",
    clicks: "0",
    reported: "—",
    provisional: false,
    state: "partial" as State,
  },
]

export const PRODUCTS = [
  {
    id: "1",
    name: "겨울 니트 머플러 — 차콜 그레이 · 남녀공용 · 180cm 롱 기장",
    sales: "84,120,000원",
    qty: "2,804",
    share: "5.9%",
  },
  {
    id: "2",
    name: "보온 텀블러 500ml",
    sales: "61,880,400원",
    qty: "3,094",
    share: "4.3%",
  },
  {
    id: "3",
    name: "캐시미어 장갑",
    sales: "40,215,000원",
    qty: "1,149",
    share: "2.8%",
  },
  {
    id: "4",
    name: "(옵션 미지정) 선물 포장",
    sales: "1,204,000원",
    qty: "602",
    share: "0.1%",
  },
]

export const DAY_ROWS = DAYS.map((d, i) => ({
  id: d.label,
  day: d.label,
  sales: `${d.value.toLocaleString("ko-KR")}원`,
  spend: `${Math.round(d.value * 0.041).toLocaleString("ko-KR")}원`,
  roas: `${(1 / 0.041).toFixed(2)}배`,
  provisional: i === DAYS.length - 1,
}))

/** 수집 시간축 — 오늘 시간대별 작업 수(막대 색 = 그 시간 가장 나쁜 결과) */
export const HOURS = [
  ["00", 0],
  ["02", 0],
  ["04", 0],
  ["06", 18, "success"],
  ["08", 2, "warning"],
  ["10", 1, "danger"],
  ["12", 0],
  ["14", 0],
  ["16", 0],
  ["18", 18, "success"],
  ["20", 0],
  ["22", 0],
] as const

export const RUNS = [
  {
    id: "run-1218-1800",
    started: "12.18 18:00:04",
    trigger: "예약",
    jobs: "18",
    fetched: "12,040",
    inserted: "11,982",
    deduped: "58",
    retries: "0",
    took: "3분 12초",
    state: "ok" as State,
  },
  {
    id: "run-1218-1012",
    started: "12.18 10:12:40",
    trigger: "사람 — 김운영",
    jobs: "1",
    fetched: "0",
    inserted: "0",
    deduped: "0",
    retries: "3",
    took: "8분 01초",
    state: "fail" as State,
  },
  {
    id: "run-1218-0815",
    started: "12.18 08:15:22",
    trigger: "재시도",
    jobs: "2",
    fetched: "1,204",
    inserted: "1,204",
    deduped: "0",
    retries: "1",
    took: "41초",
    state: "partial" as State,
  },
  {
    id: "run-1218-0600",
    started: "12.18 06:00:03",
    trigger: "예약",
    jobs: "18",
    fetched: "11,870",
    inserted: "11,809",
    deduped: "61",
    retries: "2",
    took: "3분 40초",
    state: "ok" as State,
  },
  {
    id: "run-1217-1800",
    started: "12.17 18:00:05",
    trigger: "예약",
    jobs: "18",
    fetched: "12,322",
    inserted: "12,301",
    deduped: "21",
    retries: "0",
    took: "3분 05초",
    state: "ok" as State,
  },
]

export const CHECKS = [
  {
    id: "c1",
    what: "모의몰 O 주문 1,204건 — 판이 바뀐 줄(취소 후 다시 결제)",
    when: "12.18 08:15",
    who: "확인 전",
  },
  {
    id: "c2",
    what: "매체 K 광고비 0원 — 캠페인이 꺼졌는지 확인",
    when: "12.18 06:01",
    who: "확인 전",
  },
]

export const JOB = {
  title: "모의몰 L · 브랜드 A2 — 작업 상세",
  state: "fail" as State,
  summary: [
    { label: "실행 ID", value: "run-1218-1012 / job-l-a2-0007" },
    { label: "시작", value: "2026-12-18 10:12:40" },
    { label: "끝", value: "2026-12-18 10:20:41" },
    { label: "소요", value: "8분 01초" },
    { label: "시도", value: "4번째(최대 4번)" },
    { label: "다음 재시도", value: "없음 — 끝내 실패" },
  ],
  error: {
    title: "인증이 거절되었습니다(401)",
    description:
      "연결 정보가 바뀌었을 수 있습니다. 연결 화면에서 다시 연결한 뒤 이 작업을 다시 돌리세요.",
  },
  steps: [
    { id: "auth", label: "인증", state: "error" as const },
    { id: "fetch", label: "가져오기", state: "todo" as const },
    { id: "merge", label: "정리 · 집계", state: "todo" as const },
  ],
  resume: "주문 12월 15일 18:09 다음부터 · 페이지 3",
  pages: [
    { id: "1", name: "주문 1쪽", ok: "100", fail: "0", at: "10:12:44" },
    { id: "2", name: "주문 2쪽", ok: "100", fail: "0", at: "10:12:47" },
    { id: "3", name: "주문 3쪽", ok: "0", fail: "1(401)", at: "10:20:41" },
  ],
}

export const CONNECTIONS = [
  {
    id: "p-a1",
    name: "모의몰 P · 브랜드 A1",
    kind: "판매 채널",
    every: "하루 두 번",
    last: "12.18 18:03",
    next: "12.19 06:00",
    state: "ok" as State,
  },
  {
    id: "o-a1",
    name: "모의몰 O · 브랜드 A1(정산 파일 올림)",
    kind: "판매 채널",
    every: "파일 올릴 때",
    last: "12.17 09:40",
    next: "—",
    state: "wait" as State,
  },
  {
    id: "l-a2",
    name: "모의몰 L · 브랜드 A2",
    kind: "판매 채널",
    every: "하루 두 번",
    last: "12.15 18:09",
    next: "멈춤(연속 실패 3번)",
    state: "fail" as State,
  },
  {
    id: "g-all",
    name: "매체 G · 광고 계정 전체",
    kind: "광고 매체",
    every: "하루 두 번",
    last: "12.18 18:02",
    next: "12.19 06:00",
    state: "ok" as State,
  },
  {
    id: "k-a1",
    name: "매체 K · 브랜드 A1",
    kind: "광고 매체",
    every: "하루 두 번",
    last: "12.18 18:02",
    next: "12.19 06:00",
    state: "partial" as State,
  },
]

// ── 상태 「많음」 · 「긴 문자열」 견본(가정 A2 · A3 · A4 — docs/화면-정리.md) ──

/** 많음(A2) — 기간 최대 31일(11월 17일 - 12월 17일) */
export const PERIOD_31 = { from: "2026-11-17", to: "2026-12-17" }

export const DAYS_31 = Array.from({ length: 31 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 17 + i))
  const label = dateText(d.toISOString().slice(0, 10), { style: "short" })
  // 주말이 높고 주중이 낮은 꼴 · 12월 들어 조금 오름(견본)
  const wd = d.getUTCDay()
  const base = 1150 + (wd === 0 || wd === 6 ? 260 : 0) + i * 6 + ((i * 37) % 90)
  return { label, value: base * 1_000_000 }
})

export const DAY_ROWS_31 = DAYS_31.map((d, i) => ({
  id: d.label,
  day: d.label,
  sales: `${d.value.toLocaleString("ko-KR")}원`,
  spend: `${Math.round(d.value * 0.041).toLocaleString("ko-KR")}원`,
  roas: `${(1 / 0.041).toFixed(2)}배`,
  provisional: i === DAYS_31.length - 1,
}))

/** 많음(A3) — 실행은 하루 두 번 + 사람 · 재시도로 쌓인다. 한 쪽 20줄 · 전체 137건 */
export const RUNS_TOTAL = 137
export const RUNS_20 = Array.from({ length: 20 }, (_, i) => {
  const day = 18 - Math.floor(i / 3)
  const slot = i % 3
  const hh = slot === 0 ? "18:00" : slot === 1 ? "10:12" : "06:00"
  const state: State =
    slot === 1 ? (i % 2 ? "partial" : "fail") : i % 7 === 3 ? "wait" : "ok"
  return {
    id: `run-12${day}-${hh.replace(":", "")}`,
    started: `12.${day} ${hh}:0${i % 10}`,
    trigger: slot === 1 ? "재시도" : "예약",
    jobs: slot === 1 ? "2" : "18",
    fetched:
      slot === 1 ? "1,204" : `${(11_800 + i * 37).toLocaleString("ko-KR")}`,
    inserted:
      slot === 1 ? "1,180" : `${(11_760 + i * 31).toLocaleString("ko-KR")}`,
    deduped: slot === 1 ? "24" : `${40 + i}`,
    retries: slot === 1 ? "2" : "0",
    took:
      slot === 1 ? "52초" : `3분 ${String(5 + (i % 50)).padStart(2, "0")}초`,
    state,
  }
})

export const CHECKS_MANY = Array.from({ length: 12 }, (_, i) => ({
  id: `m${i}`,
  what:
    i % 2
      ? `모의몰 O 주문 ${(120 + i * 17).toLocaleString("ko-KR")}건 — 판이 바뀐 줄(취소 후 다시 결제)`
      : `매체 K 광고비 0원 — 캠페인이 꺼졌는지 확인(${i + 1}번째 날)`,
  when: `12.${18 - Math.floor(i / 2)} ${i % 2 ? "08:15" : "06:01"}`,
  who: i < 4 ? "확인 전" : "김운영 확인",
}))

/** 많음(A3) — 작업 하나의 페이지 결과가 수십 줄(오래된 것부터) */
export const JOB_PAGES_MANY = Array.from({ length: 40 }, (_, i) => ({
  id: String(i + 1),
  name: `주문 ${i + 1}쪽`,
  ok: i === 39 ? "0" : "100",
  fail: i === 39 ? "1(401)" : "0",
  at: `10:${String(12 + Math.floor(i / 6)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
}))

/** 많음 — 연결이 늘어난 고객사(한 쪽 20줄 · 전체 24곳) */
export const CONNECTIONS_TOTAL = 24
export const CONNECTIONS_20 = Array.from({ length: 20 }, (_, i) => ({
  id: `cn-${i}`,
  name: `${i % 3 === 2 ? "매체" : "모의몰"} ${"PCOLGMK"[i % 7]} · 브랜드 A${(i % 4) + 1}`,
  kind: i % 3 === 2 ? "광고 매체" : "판매 채널",
  every: "하루 두 번",
  last: `12.18 18:${String(i).padStart(2, "0")}`,
  next: "12.19 06:00",
  state: (i === 5 ? "fail" : i === 11 ? "wait" : "ok") as State,
}))

/** 긴 문자열(A4) — 오류 메시지 · 외부 ID · 요청 ID · 긴 이름. 표 칸에서는 한 줄로 자르고 끝을 「…」 */
export const LONG = {
  brand:
    "브랜드 A1 — 겨울 시즌 한정 협업 라인(해외 직구 · 면세점 · 오프라인 팝업 포함)",
  channel:
    "모의몰 P — 브랜드 A1 공식 스토어(해외 직구 전용관 · 정기 구독관 포함)",
  connection:
    "모의몰 O · 브랜드 A1 — 정산 파일 올림(월말 정산 · 반품 정산 · 해외 정산 따로)",
  runId:
    "run-20261218-101240-manual-8f3c2a91-4b7e-4d0f-9a1c-2e6b5d7f8a90-retry-0003",
  requestId: "req_01JFXK8Z3Q4M7N2P5R8T1V6W9Y-edge-icn1-7c2f9e4a1b3d5f80",
  error:
    "인증이 거절되었습니다(401 invalid_grant: refresh token expired or revoked by the resource owner — 마지막 성공 2026-12-15 18:09:41 KST · 판매자 센터에서 비밀번호를 바꾸면 연결 정보가 함께 무효가 됩니다). 연결 화면에서 다시 연결한 뒤 이 작업을 다시 돌리세요.",
  check:
    "모의몰 O 주문 1,204건 — 판이 바뀐 줄(취소 후 다시 결제 · 같은 주문번호에 결제 수단과 금액이 달라짐 · 외부 주문번호 2026121812345678901234567890)",
}
