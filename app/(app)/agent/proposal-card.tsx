"use client"
// SC-2.4 제안 카드 · SC-2.5 승인 확인 창 — 고른 시안 W12(app/design/sian/screens/w12-agent.tsx ProposalCard · ApproveSian)
// 머리(캠페인 · 매체 · 상태 배지) → 한 줄 글 → 테두리 묶음(지금 · 제안 · 어제 · 앞 7일 평균 · 배수) → 꼬리표(기간 · 줄어드는 돈 · 남은 시간)
// → 까닭 → 끝(대기: [거절 · 승인] · 처리 뒤: 단추 자리에 결과 글) → 「근거 자세히 — 기록 보기」
// - 승인은 확인 창(성공하면 닫히고 카드가 결과로 · 실패 · 결과 모름 · 이미 처리는 창 안 오류) · 거절은 까닭(고름)을 받아 바로(확인 창 없음)
// - 조회자: 두 단추 비활성 + 「관리자만 할 수 있습니다」(서버도 거절 — E45)
// - 이미 처리 · 만료(CONFLICT)면 「이미 처리된 제안입니다」 + onChanged로 카드 상태를 새로 읽음
// 창 안은 패널을 겹치지 않는다 — 카드는 테두리 묶음(DetailList boxed)과 구분선으로 나눈다(시안 머리말)
import { useEffect, useState } from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  ConfirmDialog,
  dateText,
  DetailList,
  Prose,
  Row,
  SectionHead,
  Stack,
  StatusBadge,
  Tag,
  TextArea,
  TextLink,
  Truncate,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { NOTE_MAX } from "@/lib/agent/config.mjs"
import type { ApproveData } from "@/lib/agent/proposals"
import type { ProposalView } from "@/lib/agent/runs"
import {
  approveProposal,
  recheckProposal,
  rejectProposal,
} from "@/app/(app)/client-actions"
import { at, man, pctText, won } from "./format"

const A = COPY.screens.agent
const P = A.proposal
const TITLE_MAX = 30

type Tone = "info" | "success" | "neutral" | "warning" | "danger"

export const PROPOSAL_BADGE: Record<
  ProposalView["status"],
  { label: string; tone: Tone }
> = {
  pending: { label: P.status.pending, tone: "info" },
  approved: { label: P.status.approved, tone: "warning" },
  executed: { label: P.status.executed, tone: "success" },
  failed: { label: P.status.failed, tone: "danger" },
  rejected: { label: P.status.rejected, tone: "neutral" },
  expired: { label: P.status.expired, tone: "neutral" },
}

/** 확인 창을 연 채 그리는 견본(SC-2.5 · 견본 쪽만) */
export type DialogSample = "open" | "pending" | "error" | "already"

export type ProposalCardProps = {
  p: ProposalView
  role: "admin" | "viewer"
  /** 결정 뒤 · 이미 처리일 때 — 부른 쪽이 실행을 다시 읽는다 */
  onChanged?: () => void
  /** 기록 한 건 서랍 안 — 「기록 보기」 링크를 숨기고 「결과 확인」은 서랍 맨 아래(RecheckBar · 판정 J-53) */
  inRun?: boolean
  /** 견본 쪽만 — 확인 창을 연 채로 */
  dialog?: DialogSample
  /** 견본 쪽만 — 이미 처리(거절 · 만료 뒤 누름)를 보인다 */
  already?: boolean
}

/** 지금 시각(그린 뒤에만 — 서버 · 브라우저 글이 다르지 않게) */
function useNow() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const t = setInterval(tick, 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [])
  return now
}

const leftText = (expiresAt: string, now: number) => {
  const ms = Date.parse(expiresAt) - now
  if (ms <= 0) return null
  const h = Math.floor(ms / 3_600_000)
  return h >= 1
    ? `${h}${COPY.unit.hour}`
    : `${Math.max(1, Math.ceil(ms / 60_000))}${COPY.unit.min}`
}

/** 결과 글 — 실행됨 · 실패 · 결과 모름 · 거절 · 만료 */
function Outcome({ p }: { p: ProposalView }) {
  const r = p.result ?? {}
  const before = r.before ?? p.currentWon
  const after = r.after ?? p.proposedWon
  if (p.status === "executed")
    return (
      <Alert
        tone="success"
        title={A.result.executed(man(after))}
        description={[
          P.done(p.decidedBy ?? "—", at(p.decidedAt), man(before), man(after)),
          ...(r.mediaRequestId ? [P.requestId(r.mediaRequestId)] : []),
          ...(r.restored ? [P.restored(at(r.restored.at))] : []),
        ].join(" · ")}
      />
    )
  if (p.status === "failed")
    return p.errorType === "budget_changed" ? (
      <Alert
        tone="warning"
        title={A.result.budget_changed}
        description={
          typeof r.before === "number" && r.before !== p.currentWon
            ? P.changedNote(man(r.before))
            : P.changedNoteUnknown
        }
      />
    ) : (
      <Alert
        tone="danger"
        title={A.result.media_error}
        description={P.mediaErrorNote}
      />
    )
  if (p.status === "rejected")
    return (
      <Alert
        tone="info"
        title={A.result.rejected}
        description={[
          ...(p.decidedBy ? [P.rejectedBy(p.decidedBy, at(p.decidedAt))] : []),
          ...(p.decisionNote ? [A.run.step.rejectNote(p.decisionNote)] : []),
        ].join(" · ")}
      />
    )
  if (p.status === "expired")
    return (
      <Alert
        tone="info"
        title={
          r.superseded
            ? P.supersededNote(
                dateText(r.superseded, {
                  style: "monthDay",
                  today: p.createdAt,
                }),
              )
            : P.expiredNote
        }
      />
    )
  return null
}

export function ProposalCard({
  p: initial,
  role,
  onChanged,
  inRun,
  dialog,
  already: alreadySample,
}: ProposalCardProps) {
  const [p, setP] = useState(initial)
  // 부른 쪽이 새로 읽은 제안을 주면 카드도 그것으로(그리는 중에 맞춤 — effect 안 setState 대신)
  const [given, setGiven] = useState(initial)
  if (given !== initial) {
    setGiven(initial)
    setP(initial)
  }
  const [confirming, setConfirming] = useState(dialog !== undefined)
  const [approving, setApproving] = useState(dialog === "pending")
  const [dialogError, setDialogError] = useState<{
    title: string
    detail: string
  } | null>(
    dialog === "error"
      ? { title: A.result.media_error, detail: A.confirm.keep }
      : dialog === "already"
        ? { title: P.already, detail: A.confirm.reread }
        : null,
  )
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState<"reject" | "recheck" | null>(null)
  const [already, setAlready] = useState(alreadySample === true)
  const [error, setError] = useState<string | null>(null)
  const now = useNow()
  const admin = role === "admin"

  /** 결정 결과를 카드에 옮긴다(실행됨 · 실패 · 결과 모름) */
  const applied = (d: ApproveData) =>
    setP((x) => ({
      ...x,
      status:
        d.status === "executed"
          ? "executed"
          : d.status === "failed"
            ? "failed"
            : "approved",
      errorType:
        d.status === "executed"
          ? null
          : ((d.error as ProposalView["errorType"]) ?? x.errorType),
      result: {
        before: d.before,
        after: d.after,
        mediaRequestId: d.mediaRequestId ?? null,
        ...(d.error ? { error: d.error } : {}),
      },
    }))

  const approve = async () => {
    setApproving(true)
    setDialogError(null)
    try {
      const r = await approveProposal({ proposalId: p.id })
      if (!r.ok) {
        const e =
          r.code === "CONFLICT"
            ? { title: P.already, detail: A.confirm.reread }
            : { title: r.message, detail: A.confirm.keep }
        setDialogError(e)
        if (r.code === "CONFLICT") setAlready(true)
        throw new Error(r.code)
      }
      applied(r.data)
      onChanged?.()
      if (r.data.status === "executed") return
      setDialogError(
        r.data.status === "failed"
          ? {
              title:
                r.data.error === "budget_changed"
                  ? A.result.budget_changed
                  : A.result.media_error,
              detail: A.confirm.keep,
            }
          : { title: A.result.unknown, detail: A.confirm.keep },
      )
      throw new Error(r.data.status)
    } finally {
      setApproving(false)
    }
  }

  const reject = async () => {
    setBusy("reject")
    setError(null)
    try {
      const r = await rejectProposal({
        proposalId: p.id,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      if (r.ok) {
        setP((x) => ({
          ...x,
          status: "rejected",
          decisionNote: note.trim() || null,
          decidedAt: new Date().toISOString(),
        }))
        setRejecting(false)
        onChanged?.()
      } else if (r.code === "CONFLICT") {
        setAlready(true)
        setRejecting(false)
        onChanged?.()
      } else setError(r.message)
    } finally {
      setBusy(null)
    }
  }

  const recheck = async () => {
    setBusy("recheck")
    setError(null)
    try {
      const r = await recheckProposal({ proposalId: p.id })
      if (r.ok) {
        applied(r.data)
        onChanged?.()
      } else if (r.code === "CONFLICT") {
        setAlready(true)
        onChanged?.()
      } else setError(r.message)
    } finally {
      setBusy(null)
    }
  }

  const badge = PROPOSAL_BADGE[p.status]
  const ev = p.evidence
  const left = p.status === "pending" && now ? leftText(p.expiresAt, now) : null
  const target = `${p.sourceName} · ${p.brandName} · ${p.campaign}`
  // 긴 캠페인 이름은 제목을 말줄임하고 전체는 아랫줄 툴팁(명세 상태 「긴 문자열」 — 제목 칸은 글만 받음)
  const chars = [...p.campaignName]
  const long = chars.length > TITLE_MAX

  return (
    <Stack gap="item">
      <SectionHead
        level={4}
        title={
          long ? `${chars.slice(0, TITLE_MAX - 1).join("")}…` : p.campaignName
        }
        description={
          long ? (
            <Truncate lines={1}>{`${p.campaignName} — ${target}`}</Truncate>
          ) : (
            target
          )
        }
        action={<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
      />
      <Prose>
        <p>{P.sentence(man(p.currentWon), man(p.proposedWon))}</p>
      </Prose>
      <DetailList
        variant="boxed"
        items={[
          { label: P.current, value: won(p.currentWon) },
          {
            label: P.proposed,
            value: <strong>{won(p.proposedWon)}</strong>,
            note: P.vsNow(pctText(p.currentWon, p.proposedWon)),
          },
          // 근거 이름표 「12월 24일 광고비」(명세 SC-10 · README — 해가 다르면 연도까지 · R-366)
          {
            label: P.spendOn(
              dateText(ev.day, { style: "monthDay", today: p.createdAt }),
            ),
            value: won(ev.spendWon),
          },
          { label: P.avg7, value: won(ev.avg7Won) },
          {
            label: P.ratio,
            value: ev.ratio === null ? "—" : A.evidence.times(String(ev.ratio)),
          },
        ]}
      />
      <Row gap="tight" align="center">
        <Tag>{P.window(ev.from, ev.to)}</Tag>
        <Tag>{P.saves(man(p.currentWon - p.proposedWon))}</Tag>
        {left ? <Tag>{P.expiresIn(left)}</Tag> : null}
      </Row>
      {p.reason ? (
        <DetailList items={[{ label: P.reasonLabel, value: p.reason }]} />
      ) : null}
      {already ? (
        <Alert tone="warning" title={P.already} description={P.alreadyNote} />
      ) : null}
      {p.status === "pending" && !already ? (
        rejecting ? (
          <Stack gap="item">
            <TextArea
              label={P.rejectNote}
              rows={2}
              value={note}
              onChange={setNote}
              maxLength={NOTE_MAX}
              isOptional
              {...(error ? { errorMessage: error } : {})}
            />
            <ButtonGroup align="start" stackNarrow>
              <Button
                variant="outline"
                onPress={() => setRejecting(false)}
                isDisabled={busy === "reject"}
              >
                {P.rejectCancel}
              </Button>
              <Button
                variant="primary"
                onPress={reject}
                isPending={busy === "reject"}
              >
                {P.rejectSend}
              </Button>
            </ButtonGroup>
          </Stack>
        ) : (
          <Stack gap="item">
            <ButtonGroup align="start" stackNarrow>
              <Button
                variant="outline"
                onPress={() => setRejecting(true)}
                isDisabled={!admin}
              >
                {P.reject}
              </Button>
              <Button
                variant="primary"
                onPress={() => setConfirming(true)}
                isDisabled={!admin}
              >
                {P.approve}
              </Button>
            </ButtonGroup>
            {admin ? null : <Alert tone="info" title={P.viewer} />}
          </Stack>
        )
      ) : p.status === "approved" ? (
        <Stack gap="item">
          <Alert tone="warning" title={A.result.unknown} />
          {inRun ? null : admin ? (
            <ButtonGroup align="start">
              <Button
                variant="primary"
                onPress={recheck}
                isPending={busy === "recheck"}
              >
                {A.result.recheck}
              </Button>
            </ButtonGroup>
          ) : (
            <Alert
              tone="info"
              title={P.viewer}
              description={A.run.recheckNote}
            />
          )}
          {error ? <Alert tone="danger" title={error} /> : null}
        </Stack>
      ) : (
        <Outcome p={p} />
      )}
      {inRun ? null : (
        <TextLink
          href={`/agent?run=${encodeURIComponent(p.runId)}`}
          variant="sub"
        >
          {P.detail}
        </TextLink>
      )}
      {admin ? (
        <ConfirmDialog
          isOpen={confirming}
          onOpenChange={(o) => {
            setConfirming(o)
            if (!o) setDialogError(null)
          }}
          title={A.confirm.title}
          icon={null}
          tone="primary"
          action={A.confirm.action}
          pendingLabel={A.confirm.pending}
          cancel={A.confirm.cancel}
          isPending={approving}
          busyNote={approving ? A.confirm.busy : null}
          error={dialogError}
          notes={[A.confirm.warn, A.confirm.undo]}
          isConfirmDisabled={p.status !== "pending" || already}
          onConfirm={approve}
        >
          <Stack gap="item">
            <Prose>
              <p>{`${p.sourceName} · ${p.campaignName}`}</p>
            </Prose>
            <DetailList
              variant="boxed"
              items={[
                { label: P.current, value: won(p.currentWon) },
                {
                  label: A.confirm.next,
                  value: <strong>{won(p.proposedWon)}</strong>,
                  note: P.vsNow(pctText(p.currentWon, p.proposedWon)),
                },
              ]}
            />
          </Stack>
        </ConfirmDialog>
      ) : null}
    </Stack>
  )
}

/** 결과 모름 제안의 「결과 확인」 — 기록 한 건 서랍 맨 아래 폭 가득 주 단추(판정 J-53 ①) · 조회자는 까닭 글 */
export function RecheckBar({
  proposalId,
  role,
  onChanged,
}: {
  proposalId: string
  role: "admin" | "viewer"
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (role !== "admin")
    return (
      <Alert tone="info" title={P.viewer} description={A.run.recheckNote} />
    )
  const recheck = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await recheckProposal({ proposalId })
      if (r.ok || r.code === "CONFLICT") onChanged()
      else setError(r.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Stack gap="item">
      <Button variant="primary" fullWidth onPress={recheck} isPending={busy}>
        {A.result.recheck}
      </Button>
      {error ? <Alert tone="danger" title={error} /> : null}
    </Stack>
  )
}
