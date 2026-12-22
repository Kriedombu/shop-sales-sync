"use client"
// SC-3.1 - SC-3.4 수집 로그의 창 — W8 시안(app/design/sian/screens/w8-overlays.tsx) 그대로
// - 기간 다시 수집: 곳(전체 · 고름 — W8-5 1안) → 기간(31일까지 · 오늘까지) → 무엇을 받는지 한 문단 · 거절은 창 안 알림
// - 처음부터 다시 받기: 질문형 확인 창(주색 — W8-6 1안) + 곳 고르기 · 겹쳐 누르면 거절(E40)
// - 실행 취소: 위험 색 · 닫는 단추 「계속 진행」(결정 8-2 ①)
// - 내려받기: 기간(92일까지) · 형식 · 작업마다 한 줄 — 지금 거르기를 그대로(결정 8-5 ①)
// 창 안은 패널을 겹치지 않는다(평면 배치 — 시안 W8 그대로 · kui v0.12.0부터 창 안 Panel은 평평해지고 렌더 검사가 셈). 성공은 창이 닫히고 쪽 위 알림(onDone)
import { useState } from "react"
import {
  Checkbox,
  ConfirmDialog,
  DateRangePicker,
  DetailList,
  FormDialog,
  Prose,
  RadioGroup,
  Select,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { runSearch, type RunFilter } from "@/lib/data/runs"
import { downloadChecked } from "../export-actions"
import { cancelRun, recollect, resync } from "@/app/(app)/client-actions"

const C = COPY.screens.collect

export type Done = { title: string; description: string }
type Err = { title: string; detail: string } | null
type Range = { from: string; to: string }
type Source = { value: string; label: string }

const DAY = 86_400_000
const days = (r: Range) =>
  Math.round(
    (Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / DAY,
  ) + 1
const back = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10)

const RECOLLECT_MAX = 31
const DOWNLOAD_MAX = 92

const sourceOptions = (all: string, sources: Source[]) => [
  { value: "all", label: all },
  ...sources,
]
const pick = (v: string) => (v === "all" ? "all" : [v])

/** SC-3.1 기간 다시 수집 */
export function RecollectDialog({
  isOpen,
  onClose,
  onDone,
  today,
  sources,
  paused,
}: {
  isOpen: boolean
  onClose: () => void
  onDone: (d: Done) => void
  today: string
  sources: Source[]
  paused: number
}) {
  const R = C.recollect
  const [source, setSource] = useState("all")
  const [range, setRange] = useState<Range>({ from: back(today, 6), to: today })
  const [error, setError] = useState<Err>(null)
  const [pending, setPending] = useState(false)
  const n = days(range)
  const tooLong = (d: number): Err => ({
    title: R.tooLong,
    detail: R.tooLongHelp(d),
  })
  const close = () => {
    setError(null)
    onClose()
  }
  const submit = async () => {
    if (n > RECOLLECT_MAX) return setError(tooLong(n))
    setPending(true)
    const r = await recollect({
      from: range.from,
      to: range.to,
      sources: pick(source),
    }).finally(() => setPending(false))
    if (r.ok) {
      setError(null)
      return onDone({
        title: R.done,
        description: [
          R.doneHelp(range.from, range.to, r.data.jobIds.length),
          r.data.skipped.length > 0 ? C.skipped(r.data.skipped.length) : "",
        ]
          .filter(Boolean)
          .join(" "),
      })
    }
    if (r.code === "INVALID")
      return setError(
        n > RECOLLECT_MAX
          ? tooLong(n)
          : { title: R.badRange, detail: R.badRangeHelp },
      )
    if (r.code === "CONFLICT")
      return setError({ title: C.dialogError.title, detail: r.message })
    setError(C.dialogError)
  }
  const count = source === "all" ? sources.length : 1
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={(o) => (o ? undefined : close())}
      title={R.title}
      submitLabel={R.submit}
      pendingLabel={R.pending}
      isPending={pending}
      cancel={C.cancelText}
      error={error}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Select
        label={R.sources}
        options={sourceOptions(R.all(sources.length, paused), sources)}
        value={source}
        onChange={(v) => setSource(v ?? "all")}
      />
      <DateRangePicker
        label={R.range}
        value={range}
        onChange={(v) => {
          setRange(v)
          setError(null)
        }}
        maxValue={today}
      />
      <Prose>
        <p>{R.plan(count, n)}</p>
      </Prose>
    </FormDialog>
  )
}

/** SC-3.2 처음부터 다시 받기 */
export function ResyncDialog({
  isOpen,
  onClose,
  onDone,
  sources,
}: {
  isOpen: boolean
  onClose: () => void
  onDone: (d: Done) => void
  sources: Source[]
}) {
  const R = C.resync
  const [source, setSource] = useState("all")
  const [error, setError] = useState<Err>(null)
  const [pending, setPending] = useState(false)
  const close = () => {
    setError(null)
    onClose()
  }
  const confirm = async () => {
    setPending(true)
    const r = await resync({ sources: pick(source) }).finally(() =>
      setPending(false),
    )
    if (r.ok) {
      setError(null)
      return onDone({
        title: R.done,
        description: R.doneHelp(r.data.jobIds.length),
      })
    }
    if (r.code === "CONFLICT")
      return setError(
        (r as { reason?: string }).reason === "already_running"
          ? { title: R.running, detail: R.runningHelp }
          : { title: C.dialogError.title, detail: r.message },
      )
    setError(C.dialogError)
  }
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onOpenChange={(o) => (o ? undefined : close())}
      title={R.title}
      tone="primary"
      icon={null}
      action={R.action}
      pendingLabel={R.pending}
      isPending={pending}
      cancel={C.cancelText}
      error={error}
      onConfirm={() => void confirm()}
      notes={R.notes}
    >
      <Select
        label={R.sources}
        options={sourceOptions(R.all, sources)}
        value={source}
        onChange={(v) => {
          setSource(v ?? "all")
          setError(null)
        }}
      />
      <Prose>
        <p>{R.body}</p>
      </Prose>
    </ConfirmDialog>
  )
}

/** 취소할 실행 — 실행 줄(SC-3) · 작업 상세 서랍(SC-4)이 같은 창을 연다 */
export type CancelTarget = { triggerId: string; run: string; open: number }

/** SC-3.3 실행 취소 확인 */
export function CancelDialog({
  target: run,
  onClose,
  onDone,
}: {
  target: CancelTarget | null
  onClose: () => void
  onDone: (d: Done) => void
}) {
  const R = C.cancel
  const [error, setError] = useState<Err>(null)
  const [pending, setPending] = useState(false)
  const close = () => {
    setError(null)
    onClose()
  }
  const confirm = async () => {
    if (!run) return
    setPending(true)
    const r = await cancelRun({ triggerId: run.triggerId }).finally(() =>
      setPending(false),
    )
    if (r.ok) {
      setError(null)
      return onDone({
        title: R.done,
        description: R.doneHelp(r.data.cancelled, r.data.requested),
      })
    }
    if (r.code === "CONFLICT" || r.code === "NOT_FOUND")
      return setError({ title: R.nothing, detail: R.nothingHelp })
    setError(C.dialogError)
  }
  return (
    <ConfirmDialog
      isOpen={run !== null}
      onOpenChange={(o) => (o ? undefined : close())}
      title={R.title}
      tone="danger"
      action={R.action}
      pendingLabel={R.pending}
      isPending={pending}
      cancel={R.keep}
      error={error}
      onConfirm={() => void confirm()}
      notes={R.notes}
    >
      {run ? (
        <DetailList
          items={[
            { label: R.run, value: run.run },
            { label: R.open, value: R.openValue(run.open) },
          ]}
        />
      ) : null}
    </ConfirmDialog>
  )
}

/** SC-3.4 수집 로그 내려받기 — 지금 거르기(계기 · 상태 · ID)를 그대로 */
export function DownloadDialog({
  isOpen,
  onClose,
  onDone,
  today,
  filter,
}: {
  isOpen: boolean
  onClose: () => void
  onDone: (d: Done) => void
  today: string
  filter: RunFilter
}) {
  const R = C.download
  // 운영 지표에서 걸어 온 기간 거르기가 있으면 그 기간이 기본(목록과 같은 줄을 내려받음 — screens.md SC-3)
  const [range, setRange] = useState<Range>(
    filter.from && filter.to
      ? { from: filter.from, to: filter.to }
      : { from: back(today, 6), to: today },
  )
  const [format, setFormat] = useState<"csv" | "xlsx">("csv")
  const [perJob, setPerJob] = useState(false)
  const [error, setError] = useState<Err>(null)
  const close = () => {
    setError(null)
    onClose()
  }
  const submit = async () => {
    if (days(range) > DOWNLOAD_MAX)
      return setError({ title: R.tooLong, detail: R.tooLongHelp })
    const q = new URLSearchParams(runSearch({ ...filter, page: 1 }).slice(1))
    q.set("from", range.from)
    q.set("to", range.to)
    q.set("format", format)
    if (perJob) q.set("jobs", "1")
    if (!(await downloadChecked(`/api/export/runs?${q.toString()}`)))
      return setError({ title: R.failed, detail: R.failedHelp })
    setError(null)
    onDone({
      title: R.done,
      description: `${range.from} - ${range.to} · ${format === "csv" ? R.csv : R.xlsx}`,
    })
  }
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={(o) => (o ? undefined : close())}
      title={R.title}
      submitLabel={R.submit}
      cancel={C.cancelText}
      error={error}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <DateRangePicker
        label={R.range}
        value={range}
        onChange={(v) => {
          setRange(v)
          setError(null)
        }}
        maxValue={today}
      />
      <RadioGroup
        label={R.format}
        options={[
          { value: "csv", label: R.csv },
          { value: "xlsx", label: R.xlsx },
        ]}
        value={format}
        onChange={(v) => setFormat(v === "xlsx" ? "xlsx" : "csv")}
      />
      <Checkbox isSelected={perJob} onChange={setPerJob}>
        {R.perJob}
      </Checkbox>
      <Prose>
        <p>{R.filters}</p>
      </Prose>
    </FormDialog>
  )
}
