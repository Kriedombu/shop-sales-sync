// SC-4 작업 상세 — 서버에서 화면 글로(브라우저 시간대와 무관하게 같은 글 · 서랍 · 사건 줄 쪽이 함께 씀)
import { dateText, dateTimeText } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { JobDetail, JobStatus } from "@/lib/data/job"

const J = COPY.screens.job
const U = COPY.unit

/** 페이지 표시(notes) → 사건 문장(모르는 표시는 코드 그대로) */
export const noteText = (notes: readonly string[]) =>
  notes.map((n) => COPY.screens.events.notes[n] ?? n).join(" · ")

export type JobView = {
  id: string
  triggerId: string | null
  title: string
  where: string
  status: JobStatus
  summary: { label: string; value: string; copy?: boolean }[]
  error: { title: string; help: string; link?: string } | null
  steps: {
    id: string
    label: string
    state: JobDetail["steps"][number]["state"]
  }[]
  resume: string
  pages: {
    id: string
    n: string
    fetched: string
    inserted: string
    deduped: string
    at: string
    result: string
    failed: boolean
  }[]
  siblings: { value: string; label: string }[]
  canRerun: boolean
  canCancel: boolean
  canAck: boolean
  /** 같은 실행에서 아직 안 끝난 작업 수(취소 창의 「남은 작업」) */
  runOpen: number
}

function took(ms: number) {
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}${U.sec}`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}${U.min} ${s % 60}${U.sec}`
  return `${Math.floor(m / 60)}${U.hour} ${m % 60}${U.min}`
}

/** 재개 지점 — 곳마다 꼴이 다른 커서를 「이름 값」으로(쪽 번호 · 커서 · 오프셋 · 수정 시각) */
export function resumeText(cursor: Record<string, unknown>) {
  const parts = Object.entries(cursor)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${J.resumeKeys[k] ?? k} ${String(v)}`)
  return parts.length ? parts.join(" · ") : J.resumeStart
}

/** 해결 안내(REQ-36) — 재시도 대기면 사람이 할 일이 없다는 문구로(다시 돌리기를 권하지 않음) */
export function fixOf(type: string, status: JobStatus) {
  const f = J.fix[type] ?? J.fix.other
  return status === "retry_wait" ? { ...f, help: f.wait ?? J.fixWait } : f
}

const num = (n: number) => n.toLocaleString("ko-KR")

export function jobViewOf(d: JobDetail): JobView {
  const where = `${d.source} · ${d.brand}`
  const S = J.summary
  const end = d.finishedAt ? Date.parse(d.finishedAt) : Date.now()
  const start = d.startedAt ? Date.parse(d.startedAt) : null
  const fix =
    d.lastError && (d.status === "failed_final" || d.status === "retry_wait")
      ? fixOf(d.lastError, d.status)
      : null
  return {
    id: d.id,
    triggerId: d.triggerId,
    title: J.drawerTitle(where),
    where,
    status: d.status,
    summary: [
      ...(d.triggerId
        ? [{ label: S.run, value: d.triggerId, copy: true }]
        : []),
      { label: S.job, value: d.id, copy: true },
      ...(d.requestId
        ? [{ label: S.request, value: d.requestId, copy: true }]
        : []),
      {
        label: S.window,
        // window_to는 다음 날 00:00(넣지 않음) — 보이는 끝 날은 하루 앞
        value: `${dateText(d.windowFrom)} - ${dateText(new Date(Date.parse(d.windowTo) - 1).toISOString())}`,
      },
      {
        label: S.started,
        value: d.startedAt ? dateTimeText(d.startedAt) : S.notYet,
      },
      {
        label: S.finished,
        value: d.finishedAt ? dateTimeText(d.finishedAt) : S.notYet,
      },
      { label: S.took, value: start === null ? S.none : took(end - start) },
      {
        label: S.attempts,
        value: S.attemptsValue(d.attempts, d.maxAttempts, d.pastFinal),
      },
      {
        label: S.next,
        value: d.nextRunAt ? dateTimeText(d.nextRunAt) : S.none,
      },
      { label: S.lease, value: String(d.leaseNo) },
      ...(d.acked
        ? [
            {
              label: S.acked,
              value: S.ackedValue(d.acked.by, dateTimeText(d.acked.at)),
            },
          ]
        : []),
    ],
    error: fix,
    steps: d.steps.map((s) => ({ ...s, label: J.steps[s.id] })),
    resume: d.status === "done" ? J.summary.none : resumeText(d.cursor),
    pages: d.pages.map((p, i) => ({
      id: String(i),
      n: J.pages.page(p.n),
      fetched: num(p.fetched),
      inserted: num(p.inserted),
      deduped: num(p.deduped),
      at: dateTimeText(p.at),
      result: p.error ?? (p.notes.length > 0 ? noteText(p.notes) : J.pages.ok),
      failed: p.error !== null,
    })),
    siblings: d.siblings.map((x) => ({
      value: x.id,
      label: J.siblingOption(x.where, J.status[x.status]),
    })),
    canRerun: d.status === "failed_final",
    canCancel:
      d.triggerId !== null &&
      ["queued", "running", "retry_wait"].includes(d.status) &&
      !d.cancelRequested,
    canAck: d.status === "failed_final" && d.acked === null,
    runOpen: d.siblings.filter((x) =>
      ["queued", "running", "retry_wait"].includes(x.status),
    ).length,
  }
}

/** 사건 줄 시각 — 절대 · 초까지 · 24시간제 · 줄마다 날짜(한국 시각 — 와이어프레임 SC-4.1 5번) */
export const secondsText = (iso: string) =>
  new Date(Date.parse(iso) + 9 * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ")

/** 소요 시간 글 — 3분 12초 · 41초 · 1시간 4분(수집 로그 · 연결 상세 기록 탭) */
export function tookText(ms: number) {
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}${U.sec}`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}${U.min} ${s % 60}${U.sec}`
  return `${Math.floor(m / 60)}${U.hour} ${m % 60}${U.min}`
}
