// SC-8 알림 견본 데이터(먼저 순서 8 · 8-H) — 제목 · 본문은 실제 알림을 만드는 곳과 같은 꼴
// (lib/collect/queue.mjs 끝내 실패 · 저절로 멈춤 · lib/notify/after-run.mjs 이상 감지 · 정기 보고)
import { dateTimeText } from "kriedombu-ui"
import type { NotifySettings } from "@/lib/data/notifications-query"
import type { NoteView } from "@/app/(app)/notifications/notes-view"
import type { InboxItem } from "@/app/mock-inbox/[key]/inbox-view"

const JOB = "0b9d3c1e-6a2f-4e7b-9c1d-2f3a4b5c6d7e"
const ACC = "7f1e2d3c-4b5a-4968-8776-5a4b3c2d1e0f"
const at = (iso: string) => dateTimeText(iso)

const BASE: Omit<NoteView, "id" | "at">[] = [
  {
    kind: "job_failed_final",
    title: "수집 끝내 실패 — 모의몰 P · 브랜드 A1",
    body: "오류 유형 auth · 시도 5번. 수집 기록에서 다시 돌리거나 확인함을 누르세요.",
    href: `/collect?job=${JOB}`,
    createdAt: "2026-12-18T09:00:21Z",
    unread: true,
  },
  {
    kind: "source_auto_paused",
    title: "연결 저절로 멈춤 — 모의몰 P · 브랜드 A1",
    body: "3번 잇달아 끝내 실패해 수집을 멈췄습니다(기준 3번). 연결 설정에서 다시 켜세요.",
    href: `/connections/${ACC}`,
    createdAt: "2026-12-18T09:00:22Z",
    unread: true,
  },
  {
    kind: "anomaly",
    title: "매출 급감 42% — 브랜드 A1 · 2026-12-17",
    body: "2026-12-17 매출 1,284,000원 · 앞 7일 평균 2,213,800원(기준 ±30%)",
    href: "/?from=2026-12-17&to=2026-12-17&brand=b1",
    createdAt: "2026-12-17T21:05:10Z",
    unread: false,
  },
  {
    kind: "report_daily",
    title: "일간 보고 — 2026-12-17",
    body: "매출 8,412,300원 · 주문 214건 · 광고비 1,920,000원 · 광고 대비 매출 438%. 수집: 끝내 실패(확인 전) 1건 · 멈춘 연결 0곳",
    href: "/?from=2026-12-17&to=2026-12-17",
    createdAt: "2026-12-17T22:00:03Z",
    unread: false,
  },
  {
    kind: "report_weekly",
    title: "주간 보고 — 2026-12-08 - 2026-12-14",
    body: "매출 61,830,500원 · 주문 1,602건 · 광고비 13,410,000원 · 광고 대비 매출 461%. 수집: 끝내 실패(확인 전) 2건 · 멈춘 연결 1곳",
    href: "/?from=2026-12-08&to=2026-12-14",
    createdAt: "2026-12-14T22:00:04Z",
    unread: false,
  },
]

/** 알림 n개(앞 둘은 안 읽음 · 나머지는 다섯 꼴을 되풀이) */
export function notesSample(n: number, unread = 2): NoteView[] {
  return Array.from({ length: n }, (_, i) => {
    const b = BASE[i % BASE.length]!
    const t = new Date(
      Date.parse(b.createdAt) - Math.floor(i / BASE.length) * 86_400_000,
    )
    return {
      ...b,
      id: String(900 - i),
      createdAt: t.toISOString(),
      at: at(t.toISOString()),
      unread: i < unread,
    }
  })
}

export const LONG_TITLE =
  "수집 끝내 실패 — 모의몰 P · 아주 긴 브랜드 이름을 쓰는 고객사의 세 번째 온라인 직영 판매 채널 계정(겨울 한정 상품 전용)"

export const notifySample: NotifySettings = {
  failure: true,
  autoPaused: true,
  recon: true,
  anomaly: { enabled: true, metric: "sales", pct: 30 },
  daily: { enabled: true, hour: 7 },
  weekly: { enabled: false, hour: 7 },
  webhook: {
    url: "https://demo.example/mock/inbox/a-9f2c7e1b4d8a4c0e9b7f2a",
    enabled: true,
  },
  pending: 2,
  failed: 0,
}
export const LONG_URL =
  "https://demo.example/mock/inbox/a-9f2c7e1b4d8a4c0e9b7f2a1d6c3e8b5f0a7d2c9e4b1f6a3d8c5e0b7f2a9d4c1e6b"

export const INBOX_KEY = "a-9f2c7e1b4d8a4c0e9b7f2a"
export const INBOX_URL = `https://demo.example/mock/inbox/${INBOX_KEY}`

export function inboxRows(n: number) {
  return notesSample(n, 0).map((x, i) => ({
    id: String(300 - i),
    kind: x.kind,
    title: x.title,
    at: x.at,
  }))
}

export const inboxItem: InboxItem = {
  id: "300",
  idemKey: `job_failed_final:${JOB}:5`,
  at: at("2026-12-18T09:00:23Z"),
  headers: [
    { label: "content-type", value: "application/json" },
    { label: "idempotency-key", value: `job_failed_final:${JOB}:5` },
  ],
  body: JSON.stringify(
    {
      kind: "job_failed_final",
      title: BASE[0]!.title,
      body: BASE[0]!.body,
      subject: { job: JOB, account: ACC, error_type: "auth" },
      created_at: "2026-12-18T09:00:21.000Z",
    },
    null,
    2,
  ),
}
