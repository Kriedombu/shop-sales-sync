"use client"
// SC-11.1 대조 한 건 — 고른 시안 W13(app/design/sian/screens/w13-recon.tsx CaseSian · ResolveSian · UndoSian · LinkSian)
// 목록 위 오른쪽 서랍(주소 /recon?case=<건 ID>). 몸: 상태 · 지급액 → (처리 덩이 — 서랍 맨 위 제자리 · J-67) → 정산서 → 이어진 입금(사람 짝은 떼기)
// → 차이 → 정산서 줄 견줌 → 수수료 견줌 → 건 기록. 단추 줄은 서랍 아래 고정 — 안 맞음: 이어 붙이기(입금 없음 · 정산서 없는 입금만) · 처리,
// 처리함: 되돌리기(가운데 확인 창), 조회자: 「관리자만 할 수 있습니다」. 이어 붙이기(SC-11.3 · ?step=link)는 같은 서랍 안 단계
// 다른 고객사의 건 · 없는 건은 같은 「찾을 수 없습니다」(E57)
import { useRouter } from "next/navigation"
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  ConfirmDialog,
  DataTable,
  DetailList,
  Divider,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Prose,
  Row,
  SearchField,
  SectionHead,
  Select,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusLine,
  TextLink,
  Timeline,
  dateTimeText,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { LinkCandidate, ReconCase } from "@/lib/data/recon"
import type { ReconQuery } from "@/lib/data/recon-query"
import {
  findLinkCandidates,
  linkRecon,
  reopenRecon,
  resolveRecon,
  unlinkRecon,
} from "@/app/(app)/client-actions"
import { caseTitle, day, period, signed, won } from "./format"
import type { DrawerCase } from "./page"
import { StatusCell } from "./recon-view"

const R = COPY.screens.recon
const D = R.drawer
const RS = R.resolve
const L = R.link

/** 처리 까닭 다섯(명세 SC-11.2 · lib/recon/actions.ts RESOLVE_REASONS 차례) */
const REASONS = (
  ["fee_adjust", "refund_deduct", "reserve_hold", "bank_fee", "other"] as const
).map((value) => ({ value, label: R.reasons[value] }))

/** 정산서는 10건까지(lib/recon/rules.mjs LINK_MAX) */
const LINK_MAX = 10
const NOTE_MAX = 200

const LINKABLE = ["missing", "no_statement"]
const isOpenCase = (c: ReconCase) =>
  ["missing", "amount_diff", "duplicate", "ambiguous", "no_statement"].includes(
    c.status,
  )

type Flash = {
  id: string
  tone: "success" | "danger"
  title: string
  description?: string
}

/** 견본 쪽만(app/layout-preview/recon) — 누른 뒤의 모습(처리 덩이 · 되돌리기 창 · 이어 붙이기 · 위 알림)을 연 채로 그린다 */
export type DrawerSample = {
  resolve?: {
    reason?: string
    note?: string
    errors?: { reason?: boolean; note?: boolean }
    failed?: string
    pending?: boolean
  }
  undo?: "open" | "pending" | "error" | "conflict"
  link?: { picked?: string[]; failed?: string; pending?: boolean }
  flash?: Omit<Flash, "id">
  /** 다른 줄을 눌러 기다리는 서랍 뼈대 */
  loading?: boolean
}

const reasonText = (v: unknown) =>
  typeof v === "string" && v in R.reasons
    ? R.reasons[v as keyof typeof R.reasons]
    : null

/** 건 기록 한 줄 */
function eventText(e: ReconCase["events"][number]) {
  const label =
    e.kind in R.event ? R.event[e.kind as keyof typeof R.event] : e.kind
  const d = e.detail ?? {}
  if (e.kind === "resolved") {
    const why = reasonText(d.reason)
    const note = typeof d.note === "string" ? d.note : ""
    return why ? `${label} — ${D.resolvedNote(why, note)}` : label
  }
  if (
    e.kind === "changed" ||
    e.kind === "closed" ||
    e.kind === "reopened_by_change"
  ) {
    const from = R.status[d.from as keyof typeof R.status]
    const to = R.status[d.to as keyof typeof R.status]
    return from && to ? `${label} — ${from} → ${to}` : label
  }
  if (e.kind === "opened") {
    const st = R.status[d.status as keyof typeof R.status]
    return st ? `${label} — ${st}` : label
  }
  return label
}

/**
 * 임시(협업 요청 K-19): kui 떠남 막기는 확인 창이 잠긴 동안 같은 주소 기록을 더했다가 풀릴 때 history.back()으로 지우는데, 그 popstate가
 * 서랍의 뒤로 가기 감시(use-overlay onPop)에 닿는다. 서랍은 줄을 누른 순간(주소가 ?case=로 바뀌기 전) 열려 「연 주소」를 /recon으로
 * 기억하므로 「뒤로 갔다」고 보고 닫는다(2026-12-22 e2e 흔적 — 확인 창 「되돌리기」 클릭과 같은 호출 줄). 닫기 요청이 popstate에서 왔고
 * 주소의 case가 아직 이 건이면 무시한다 — 진짜 뒤로 가기(주소에서 건이 빠지거나 바뀜)는 그대로 닫힘. test/e2e/recon-screen.test.mjs가 지킴
 */
function usePopstateClose() {
  const popping = useRef(false)
  useEffect(() => {
    const mark = () => {
      popping.current = true
      setTimeout(() => (popping.current = false), 0)
    }
    window.addEventListener("popstate", mark, true)
    return () => window.removeEventListener("popstate", mark, true)
  }, [])
  /** 이 닫기 요청을 무시할지 — popstate에서 왔고 주소가 아직 이 건 */
  return (caseId: string | null) =>
    popping.current &&
    caseId !== null &&
    new URLSearchParams(location.search).get("case") === caseId
}

/** 처리 덩이(SC-11.2) — 서랍 맨 위 제자리 */
function ResolveBlock({
  c,
  onCancel,
  onDone,
  sample,
}: {
  c: ReconCase
  onCancel: () => void
  onDone: () => void
  sample?: DrawerSample["resolve"]
}) {
  const [reason, setReason] = useState<string | null>(sample?.reason ?? null)
  const [note, setNote] = useState(sample?.note ?? "")
  const [errors, setErrors] = useState<{ reason?: boolean; note?: boolean }>(
    sample?.errors ?? {},
  )
  const [failed, setFailed] = useState<string | null>(sample?.failed ?? null)
  const [busy, start] = useTransition()
  const pending = busy || !!sample?.pending
  const submit = () => {
    const n = note.trim()
    const e = {
      ...(reason ? {} : { reason: true }),
      ...(n.length === 0 || n.length > NOTE_MAX ? { note: true } : {}),
    }
    setErrors(e)
    if (e.reason || e.note) return
    setFailed(null)
    start(async () => {
      const r = await resolveRecon({ caseId: c.id, reason, note: n })
      if (r.ok) return onDone()
      const fields =
        (r as { errors?: { field: string; code: string }[] }).errors ?? []
      if (fields.length)
        setErrors({
          reason: fields.some((f) => f.field === "reason"),
          note: fields.some((f) => f.field === "note"),
        })
      setFailed(r.code === "CONFLICT" ? r.message : RS.failedHelp)
    })
  }
  return (
    <Stack gap="item">
      <Divider />
      <SectionHead title={RS.title} level={3} />
      <DetailList
        variant="boxed"
        items={[
          {
            label: RS.target,
            value: c.expected === null ? "—" : won(c.expected),
          },
          { label: D.diff, value: <strong>{signed(c.diff)}</strong> },
        ]}
      />
      {failed ? (
        <Alert tone="danger" title={RS.failed} description={failed} />
      ) : null}
      <Select
        label={RS.reason}
        isRequired
        options={REASONS}
        value={reason}
        onChange={(v) => {
          setReason(v)
          setErrors((x) => ({ ...x, reason: false }))
        }}
        {...(errors.reason ? { errorMessage: RS.reasonRequired } : {})}
      />
      <Field
        label={RS.note}
        isRequired
        showCount
        maxLength={NOTE_MAX}
        value={note}
        onChange={(v) => {
          setNote(v)
          setErrors((x) => ({ ...x, note: false }))
        }}
        {...(errors.note ? { errorMessage: RS.noteRequired } : {})}
      />
      <ButtonGroup align="end">
        <Button variant="outline" onPress={onCancel} isDisabled={pending}>
          {RS.cancel}
        </Button>
        <Button
          variant="primary"
          onPress={submit}
          isPending={pending}
          pendingLabel={RS.pending}
        >
          {RS.submit}
        </Button>
      </ButtonGroup>
      <Divider />
    </Stack>
  )
}

/** 한 건 몸 — 정산서 → 이어진 입금 → 차이 → 줄 견줌 → 수수료 견줌 → 건 기록 */
function CaseBody({
  c,
  role,
  top,
  onUnlink,
  unlinking,
}: {
  c: ReconCase
  role: "admin" | "viewer"
  top?: ReactNode
  onUnlink: (txnId: string) => void
  unlinking: string | null
}) {
  const s0 = c.statementList[0]
  const sum = (k: "gross" | "fee" | "deduction") =>
    c.statementList.every((x) => x[k] !== null)
      ? c.statementList.reduce((a, x) => a + (x[k] ?? 0), 0)
      : null
  const gross = sum("gross")
  const fee = sum("fee")
  const deduction = sum("deduction")
  const diffNote =
    c.overdueBiz !== null
      ? D.overdue(c.overdueBiz)
      : c.lateBiz !== null
        ? D.lateBy(c.lateBiz)
        : undefined
  const manual = c.deposits.some((d) => d.manual)
  return (
    <Stack gap="card">
      <Row gap="tight" align="center">
        <StatusCell r={c} />
        {c.expected !== null ? <span>{D.payout(won(c.expected))}</span> : null}
      </Row>
      {top}
      <Stack gap="item">
        <SectionHead
          title={
            c.statementList.length > 1
              ? D.statementCount(c.statementList.length)
              : D.statement
          }
          level={3}
        />
        {s0 ? (
          <DetailList
            variant="boxed"
            items={[
              { label: D.gross, value: gross === null ? "—" : won(gross) },
              { label: D.fee, value: fee === null ? "—" : signed(-fee) },
              {
                label: D.deduction,
                value: deduction === null ? "—" : signed(-deduction),
              },
              {
                label: D.payoutLabel,
                value: <strong>{won(c.expected ?? 0)}</strong>,
              },
              {
                label: D.payDate,
                value: c.statementList.map((x) => day(x.payDate)).join(" · "),
              },
              {
                label: D.period,
                value:
                  c.statementList
                    .map((x) => period(x.periodFrom, x.periodTo))
                    .filter(Boolean)
                    .join(" · ") || "—",
              },
              {
                label: D.revision,
                value: c.statementList
                  .map((x) =>
                    x.revision === null ? "—" : D.revisionValue(x.revision),
                  )
                  .join(" · "),
              },
            ]}
          />
        ) : (
          <EmptyState variant="line" title={R.cols.noStatement} />
        )}
      </Stack>
      <Stack gap="item">
        <SectionHead title={D.deposits} level={3} />
        <DataTable
          label={D.deposits}
          variant="flush"
          narrow="list"
          listBelow={640}
          rows={c.deposits.map((d) => ({ ...d, id: d.txnId }))}
          columns={[
            {
              id: "day",
              label: D.day,
              cell: (d) => day(d.day),
              isNowrap: true,
            },
            {
              id: "amount",
              label: D.amount,
              cell: (d) => won(d.amount),
              isNumeric: true,
              isNowrap: true,
            },
            {
              id: "cp",
              label: D.counterparty,
              cell: (d) => d.counterparty || "—",
            },
            { id: "txn", label: D.txn, cell: (d) => d.txnId },
            ...(manual
              ? [
                  {
                    id: "act",
                    label: D.action,
                    srLabel: D.unlink,
                    cell: (d: ReconCase["deposits"][number]) =>
                      d.manual && role === "admin" ? (
                        <Button
                          variant="ghost"
                          onPress={() => onUnlink(d.txnId)}
                          isPending={unlinking === d.txnId}
                          isDisabled={unlinking !== null}
                        >
                          {D.unlink}
                        </Button>
                      ) : (
                        "—"
                      ),
                    isNowrap: true,
                  },
                ]
              : []),
          ]}
          empty={<EmptyState variant="line" title={D.noDeposits} />}
        />
      </Stack>
      {c.status === "waiting" ? null : (
        <DetailList
          variant="boxed"
          items={[
            {
              label: D.diff,
              value: <strong>{signed(c.diff)}</strong>,
              ...(diffNote ? { note: diffNote } : {}),
            },
          ]}
        />
      )}
      {c.statementList.length > 0 ? (
        <Stack gap="item">
          <SectionHead
            title={
              (c.linesDiff ?? c.lines.length) > 0
                ? D.lines(c.linesDiff ?? c.lines.length)
                : D.linesNone
            }
            level={3}
          />
          {c.lines.length > 0 ? (
            <DataTable
              label={D.lines(c.linesDiff ?? c.lines.length)}
              variant="flush"
              narrow="list"
              listBelow={640}
              rows={c.lines.map((l) => ({ ...l, id: l.orderId }))}
              columns={[
                { id: "order", label: D.order, cell: (l) => l.orderId },
                {
                  id: "theirs",
                  label: D.theirs,
                  cell: (l) => won(l.theirs),
                  isNumeric: true,
                  isNowrap: true,
                },
                {
                  id: "ours",
                  label: D.ours,
                  cell: (l) => (l.ours === null ? D.oursMissing : won(l.ours)),
                  isNumeric: true,
                  isNowrap: true,
                },
                {
                  id: "gap",
                  label: D.diff,
                  cell: (l) => signed(l.theirs - (l.ours ?? 0)),
                  isNumeric: true,
                  isNowrap: true,
                },
              ]}
            />
          ) : null}
        </Stack>
      ) : null}
      {c.statementList.length > 0 ? (
        <Stack gap="item">
          <SectionHead title={D.feeCheck} level={3} />
          {fee !== null && c.feeDiff !== null ? (
            <DetailList
              variant="boxed"
              items={[
                { label: D.feeStatement, value: won(fee) },
                { label: D.feeCalc, value: won(fee - c.feeDiff) },
                { label: D.diff, value: signed(c.feeDiff) },
              ]}
            />
          ) : (
            <Prose>
              <p>{D.feeNoRate}</p>
            </Prose>
          )}
        </Stack>
      ) : null}
      <Stack gap="item">
        <SectionHead title={D.history} level={3} />
        <Timeline
          label={D.history}
          empty={D.historyEmpty}
          items={c.events.map((e) => ({
            id: e.id,
            text: eventText(e),
            at: { dateTime: e.at, text: dateTimeText(e.at) },
            who: e.who ?? R.event.server,
          }))}
        />
      </Stack>
    </Stack>
  )
}

/** 이어 붙이기 단계(SC-11.3) — 정산서 없는 입금 → 정산서 여러 건(10건까지) · 입금 없음 → 입금 하나.
 *  고른 것은 건 · 서버가 준 후보가 바뀌면 비움(열쇠를 견줘 다시 만듦 — 효과 없이) */
function useLink(
  c: ReconCase | null,
  initial: LinkCandidate[] | null,
  samplePicked: string[] = [],
) {
  const key = `${c?.id ?? ""}|${(initial ?? []).map((r) => r.id).join(",")}`
  const [state, setState] = useState({
    key,
    picked: samplePicked,
    rows: initial ?? [],
  })
  const cur =
    state.key === key ? state : { key, picked: [], rows: initial ?? [] }
  const byStatement = c?.status === "no_statement"
  const target = byStatement
    ? (c?.deposits[0]?.amount ?? 0)
    : (c?.expected ?? 0)
  const sum = cur.rows
    .filter((r) => cur.picked.includes(r.id))
    .reduce((a, r) => a + r.amount, 0)
  const left = target - sum
  return {
    rows: cur.rows,
    picked: cur.picked,
    byStatement,
    target,
    sum,
    left,
    ready: cur.picked.length > 0,
    pick: (keys: string[]) =>
      setState({
        ...cur,
        // 입금은 하나만 — 새로 고른 것이 앞 것을 갈음
        picked: byStatement
          ? keys.slice(0, LINK_MAX)
          : keys.filter((k) => !cur.picked.includes(k)).slice(-1),
      }),
    setRows: (rows: LinkCandidate[]) => setState({ key, rows, picked: [] }),
  }
}

function LinkBody({
  c,
  link,
  failed,
  onBack,
  onResolve,
}: {
  c: ReconCase
  link: ReturnType<typeof useLink>
  failed: string | null
  onBack: () => void
  onResolve: () => void
}) {
  const [searching, start] = useTransition()
  const [searchFailed, setSearchFailed] = useState(false)
  const t = c.deposits[0]
  const over = link.byStatement && link.picked.length >= LINK_MAX
  return (
    <Stack gap="card">
      <TextLink
        href="#"
        variant="sub"
        onClick={(e) => {
          e.preventDefault()
          onBack()
        }}
      >
        {L.back}
      </TextLink>
      {failed ? (
        <Alert tone="danger" title={L.failed} description={failed} />
      ) : null}
      <DetailList
        variant="boxed"
        items={
          link.byStatement && t
            ? [
                { label: L.txn, value: `${day(t.day)} · ${won(t.amount)}` },
                { label: D.counterparty, value: t.counterparty || "—" },
              ]
            : [
                {
                  label: L.statement,
                  value: `${day(c.payDate)} · ${won(c.expected ?? 0)}`,
                },
                {
                  label: D.period,
                  value: period(c.periodFrom, c.periodTo) ?? "—",
                },
              ]
        }
      />
      <Stack gap="item">
        <SearchField
          label={L.search}
          placeholder={L.searchPlaceholder}
          onSearch={(q) =>
            start(async () => {
              setSearchFailed(false)
              const r = await findLinkCandidates({ caseId: c.id, q })
              if (r.ok) link.setRows(r.data)
              else setSearchFailed(true)
            })
          }
        />
        <Prose>
          <p>
            <small>
              {link.byStatement
                ? L.scopeStatements(c.mallName ?? c.mall ?? "—")
                : L.scopeTxns}
            </small>
          </p>
        </Prose>
        {searchFailed ? <Alert tone="danger" title={R.readFailed} /> : null}
        {over ? (
          <StatusLine tone="warning">{L.max(LINK_MAX)}</StatusLine>
        ) : null}
      </Stack>
      <DataTable
        label={L.candidates}
        variant="flush"
        narrow="list"
        listBelow={640}
        selectionMode="multiple"
        selectedKeys={link.picked}
        onSelectionChange={link.pick}
        isLoading={searching}
        rowName={(r) =>
          r.kind === "statement"
            ? `${day(r.payDate)} ${r.brandName ?? ""} ${won(r.amount)}`
            : `${day(r.day)} ${r.counterparty} ${won(r.amount)}`
        }
        rows={link.rows}
        columns={
          link.byStatement
            ? [
                {
                  id: "payDate",
                  label: D.payDate,
                  cell: (r) => (r.kind === "statement" ? day(r.payDate) : "—"),
                  isNowrap: true,
                },
                {
                  id: "brand",
                  label: R.filter.brand,
                  cell: (r) =>
                    r.kind === "statement"
                      ? (r.brandName ?? R.cols.allBrands)
                      : "—",
                },
                {
                  id: "period",
                  label: D.period,
                  cell: (r) =>
                    r.kind === "statement"
                      ? (period(r.periodFrom, r.periodTo) ?? "—")
                      : "—",
                  isNowrap: true,
                },
                {
                  id: "amount",
                  label: D.payoutLabel,
                  cell: (r) => won(r.amount),
                  isNumeric: true,
                  isNowrap: true,
                },
              ]
            : [
                {
                  id: "day",
                  label: D.day,
                  cell: (r) => (r.kind === "txn" ? day(r.day) : "—"),
                  isNowrap: true,
                },
                {
                  id: "amount",
                  label: D.amount,
                  cell: (r) => won(r.amount),
                  isNumeric: true,
                  isNowrap: true,
                },
                {
                  id: "cp",
                  label: D.counterparty,
                  cell: (r) => (r.kind === "txn" ? r.counterparty || "—" : "—"),
                },
              ]
        }
        empty={
          <EmptyState
            variant="line"
            title={L.noCandidates}
            description={L.noCandidatesHelp}
          />
        }
      />
      <DetailList
        variant="boxed"
        items={[
          {
            label: link.byStatement ? L.txnAmount : D.payoutLabel,
            value: won(link.target),
          },
          { label: L.picked(link.picked.length), value: won(link.sum) },
          {
            label: L.left,
            value: <strong>{signed(link.left)}</strong>,
            ...(link.left !== 0 && link.picked.length > 0
              ? {
                  action: (
                    <TextLink
                      href="#"
                      variant="sub"
                      onClick={(e) => {
                        e.preventDefault()
                        onResolve()
                      }}
                    >
                      {L.resolveInstead}
                    </TextLink>
                  ),
                }
              : {}),
          },
        ]}
      />
    </Stack>
  )
}

export function CaseDrawer({
  drawer,
  loading,
  role,
  step,
  onClose,
  onStep,
  onMoved,
  sample,
}: {
  drawer: DrawerCase | null
  /** 다른 줄을 눌러 서버 응답을 기다리는 중 */
  loading: boolean
  role: "admin" | "viewer"
  step: ReconQuery["step"]
  onClose: () => void
  onStep: (step: ReconQuery["step"]) => void
  /** 이어 붙이기 · 떼기로 건이 합쳐지거나 나뉘어 다른 건으로 옮겨 감(null이면 서랍을 닫음) */
  onMoved: (caseId: string | null) => void
  /** 견본 쪽만 */
  sample?: DrawerSample
}) {
  const router = useRouter()
  const c = drawer && "data" in drawer ? drawer.data : null
  const admin = role === "admin"
  const leakedPop = usePopstateClose()
  const [flash, setFlash] = useState<Flash | null>(
    sample?.flash && c ? { ...sample.flash, id: c.id } : null,
  )
  const [undoOpen, setUndoOpen] = useState(!!sample?.undo)
  const [undoError, setUndoError] = useState<{
    title: string
    detail: string
  } | null>(
    sample?.undo === "conflict"
      ? { title: R.conflict.not_resolved, detail: R.undo.reread }
      : sample?.undo === "error"
        ? { title: R.undo.failed, detail: RS.failedHelp }
        : null,
  )
  const [undoing, setUndoing] = useState(sample?.undo === "pending")
  const [unlinking, setUnlinking] = useState<string | null>(null)
  const [linkFailed, setLinkFailed] = useState<string | null>(
    sample?.link?.failed ?? null,
  )
  const [linkBusy, startLink] = useTransition()
  const linking = linkBusy || !!sample?.link?.pending
  const link = useLink(
    c,
    drawer && "data" in drawer ? drawer.candidates : null,
    sample?.link?.picked,
  )
  const shownFlash = flash && c && flash.id === c.id ? flash : null
  const linkable = !!c && !c.resolved && LINKABLE.includes(c.status)
  const inLink = admin && step === "link" && linkable
  const inResolve =
    admin && step === "resolve" && !!c && isOpenCase(c) && !c.resolved

  const undo = async () => {
    if (!c) return
    setUndoing(true)
    setUndoError(null)
    try {
      const r = await reopenRecon({ caseId: c.id })
      if (!r.ok) {
        setUndoError(
          r.code === "CONFLICT"
            ? { title: r.message, detail: R.undo.reread }
            : { title: R.undo.failed, detail: RS.failedHelp },
        )
        throw new Error(r.code)
      }
      setFlash({ id: c.id, tone: "success", title: R.undo.done })
      router.refresh()
    } finally {
      setUndoing(false)
    }
  }

  const unlink = (txnId: string) => {
    if (!c) return
    setUnlinking(txnId)
    void unlinkRecon({ txnId, caseKey: c.caseKey })
      .then((r) => {
        if (!r.ok) {
          setFlash({ id: c.id, tone: "danger", title: r.message })
          router.refresh()
          return
        }
        const next = r.data.caseId
        if (next) setFlash({ id: next, tone: "success", title: L.unlinked })
        onMoved(next)
      })
      .finally(() => setUnlinking(null))
  }

  const submitLink = () => {
    if (!c) return
    setLinkFailed(null)
    startLink(async () => {
      const picked = link.rows.filter((r) => link.picked.includes(r.id))
      const input = link.byStatement
        ? {
            txnId: c.deposits[0]?.txnId ?? "",
            statementIds: picked.flatMap((r) =>
              r.kind === "statement"
                ? [{ accountId: r.accountId, settleId: r.settleId }]
                : [],
            ),
          }
        : {
            txnId: picked[0]?.kind === "txn" ? picked[0].txnId : "",
            statementIds: c.statementList.map((s) => ({
              accountId: s.accountId,
              settleId: s.settleId,
            })),
          }
      const r = await linkRecon(input)
      if (!r.ok) {
        setLinkFailed(r.message)
        if (r.code === "CONFLICT") router.refresh()
        return
      }
      const next = r.data.caseId
      if (next) setFlash({ id: next, tone: "success", title: L.done })
      onMoved(next)
    })
  }

  const footer: ReactNode =
    !c || loading ? undefined : !admin ? (
      <Alert
        tone="info"
        title={R.viewerOnly}
        description={R.viewerNotice.description}
      />
    ) : inLink ? (
      <Stack gap="tight">
        <StatusLine
          tone={link.ready && link.left === 0 ? "success" : "warning"}
        >
          {!link.ready
            ? L.pickFirst
            : link.left === 0
              ? L.ok
              : L.leftover(signed(link.left))}
        </StatusLine>
        <ButtonGroup align="end">
          <Button
            variant="outline"
            onPress={() => onStep(null)}
            isDisabled={linking}
          >
            {L.cancel}
          </Button>
          <Button
            variant="primary"
            onPress={submitLink}
            isDisabled={!link.ready}
            isPending={linking}
            pendingLabel={L.pending}
          >
            {L.submit}
          </Button>
        </ButtonGroup>
      </Stack>
    ) : inResolve ? undefined : c.resolved ? (
      <ButtonGroup align="end">
        <Button variant="primary" onPress={() => setUndoOpen(true)}>
          {D.reopen}
        </Button>
      </ButtonGroup>
    ) : isOpenCase(c) ? (
      <ButtonGroup align="end">
        {linkable ? (
          <Button variant="outline" onPress={() => onStep("link")}>
            {D.link}
          </Button>
        ) : null}
        <Button variant="primary" onPress={() => onStep("resolve")}>
          {D.resolve}
        </Button>
      </ButtonGroup>
    ) : undefined

  const title = c && !loading ? (inLink ? L.title : caseTitle(c)) : R.title

  return (
    <>
      <Drawer
        title={title}
        placement="right"
        size="panel"
        isOpen={drawer !== null || loading}
        onOpenChange={(o) =>
          o || leakedPop(c?.id ?? null) ? undefined : onClose()
        }
        closeLabel={D.close}
        footer={footer}
        // 주소가 열림의 기준 — kui 기본(안의 링크를 누르면 닫힘)이 onClose의 주소 이동으로 링크 이동을 덮지 않게(R-328)
        closeOnLink={false}
      >
        {loading || drawer === null ? (
          <SkeletonGroup label={D.loading}>
            <Stack>
              <Skeleton shape="line" width="30%" />
              <Skeleton lines={6} />
              <Skeleton shape="box" />
            </Stack>
          </SkeletonGroup>
        ) : "notFound" in drawer ? (
          <EmptyState
            variant="line"
            title={R.notFound}
            description={R.notFoundHelp}
          />
        ) : "loadError" in drawer ? (
          <ErrorState
            variant="block"
            title={R.readFailed}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : inLink ? (
          <LinkBody
            key={drawer.data.id}
            c={drawer.data}
            link={link}
            failed={linkFailed}
            onBack={() => onStep(null)}
            onResolve={() => onStep("resolve")}
          />
        ) : (
          // 임시(협업 요청 K-18): 서랍 폭에서 표는 목록 꼴이고 숨은 표(grid · tabindex 0)가 DOM에 남는다 — kui DialogBody는 숨은 것까지
          // 「초점 갈 곳」으로 세어 스크롤되는 몸에 tabIndex를 주지 않아(dialog-parts.js FOCUSABLE) 키보드로 몸을 넘길 수 없음(axe
          // scrollable-region-focusable). 고쳐지면 이 묶음을 뺀다 — test/e2e/recon-previews.test.mjs의 axe가 지킴
          <div role="region" aria-label={D.body} tabIndex={0}>
            <CaseBody
              key={drawer.data.id}
              c={drawer.data}
              role={role}
              onUnlink={unlink}
              unlinking={unlinking}
              top={
                <>
                  {shownFlash ? (
                    <Alert
                      tone={shownFlash.tone}
                      title={shownFlash.title}
                      {...(shownFlash.description
                        ? { description: shownFlash.description }
                        : {})}
                    />
                  ) : null}
                  {inResolve ? (
                    <ResolveBlock
                      c={drawer.data}
                      {...(sample?.resolve ? { sample: sample.resolve } : {})}
                      onCancel={() => onStep(null)}
                      onDone={() => {
                        setFlash({
                          id: drawer.data.id,
                          tone: "success",
                          title: RS.done,
                          description: RS.doneHelp,
                        })
                        onStep(null)
                      }}
                    />
                  ) : null}
                </>
              }
            />
          </div>
        )}
      </Drawer>
      {c && c.resolved && admin ? (
        <ConfirmDialog
          isOpen={undoOpen}
          onOpenChange={(o) => {
            setUndoOpen(o)
            if (!o) setUndoError(null)
          }}
          title={R.undo.title}
          icon={null}
          tone="primary"
          action={R.undo.action}
          pendingLabel={R.undo.pending}
          cancel={R.undo.cancel}
          isPending={undoing}
          error={undoError}
          notes={[R.undo.note]}
          onConfirm={undo}
        >
          <DetailList
            variant="boxed"
            items={[
              { label: R.undo.case, value: caseTitle(c) },
              { label: D.diff, value: signed(c.diff) },
              {
                label: R.undo.reason,
                value: reasonText(c.resolveReason) ?? "—",
              },
              {
                label: R.undo.who,
                value: [
                  c.resolvedBy ?? "—",
                  c.resolvedAt ? dateTimeText(c.resolvedAt) : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              },
            ]}
          />
        </ConfirmDialog>
      ) : null}
    </>
  )
}
