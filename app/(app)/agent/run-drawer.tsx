"use client"
// SC-10.1 에이전트 기록 한 건 — 고른 시안 W12(app/design/sian/screens/w12-agent.tsx AgentRunSian · 판정 W12-6 목록 위 오른쪽 서랍)
// 주소 /agent?run=<실행 ID>(/agent/[id]는 여기로 넘김). 머리(상태 · 물은 사람 · 시각 · 모드 · 모델 · 걸린 시간 · 사용량 · 실행 ID 복사)
// → 세로 시간줄: 질문 → 모델 왕복마다(도구 부름 · 오류) → 도구(입력 · 결과 접힌 JSON · 복사) → 답 → 제안(카드 — 대기면 여기서도 승인 · 거절)
// → 결정(누가 · 언제 · 거절 까닭) → 실행(매체 요청 ID 복사 · 전후 예산 · 성공 · 실패)
// 다른 고객사의 실행 · 없는 ID는 같은 「찾을 수 없습니다」(있는지 알리지 않음 — T-88)
import { useRouter } from "next/navigation"
import type { ReactNode } from "react"
import {
  CodeBlock,
  CopyButton,
  dateText,
  DetailList,
  Disclosure,
  Drawer,
  EmptyState,
  ErrorState,
  Prose,
  Row,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  StatusIcon,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { ProposalView, RunView, StepView } from "@/lib/agent/runs"
import { ownProposal } from "@/lib/agent/config.mjs"
import { at, man } from "./format"
import { PROPOSAL_BADGE, ProposalCard, RecheckBar } from "./proposal-card"

const A = COPY.screens.agent
const R = A.run
const S = R.step

export type DrawerRun = RunView | { notFound: true } | { loadError: true }

type Kind = "success" | "warning" | "danger" | "info"

type Entry = {
  id: string
  kind: Kind
  title: string
  at: string | null
  summary: ReactNode
  body?: ReactNode
}

const json = (v: unknown) => JSON.stringify(v, null, 2)

const RUN_BADGE: Record<RunView["status"], { label: string; tone: Kind }> = {
  running: { label: A.history.state.running, tone: "info" },
  done: { label: A.history.state.done, tone: "success" },
  failed: { label: A.history.state.failed, tone: "danger" },
}

const failText = (type: string | null) =>
  A.failed.type[(type ?? "model_error") as keyof typeof A.failed.type] ??
  type ??
  "—"

/** 도구 결과 한 줄 */
function toolSummary(s: StepView): string {
  const out = (s.output ?? {}) as Record<string, unknown>
  if (s.isError) return S.error(String(out.error ?? "—"))
  if (s.tool === "find_spikes")
    return S.spikes(Array.isArray(out.spikes) ? out.spikes.length : 0)
  if (s.tool === "propose_budget_change")
    return out.existing
      ? S.existing
      : S.proposed(
          A.evidence.tool.propose_budget_change,
          man(Number(out.currentWon)),
          man(Number(out.proposedWon)),
        )
  const rows = Array.isArray(out.rows) ? out.rows.length : null
  const metrics = Array.isArray(out.metrics)
    ? out.metrics.map((m) => A.evidence.metrics[String(m)] ?? m).join(" · ")
    : ""
  return [
    out.from && out.to ? `${out.from} – ${out.to}` : null,
    metrics || null,
    rows === null ? null : S.rows(rows),
  ]
    .filter(Boolean)
    .join(" · ")
}

/** 모델 · 도구 단계 → 시간줄 칸 */
function stepEntry(s: StepView, round: number): Entry {
  const out = (s.output ?? {}) as Record<string, unknown>
  if (s.kind === "model") {
    const tools = Array.isArray(out.tools) ? (out.tools as string[]) : []
    const text = typeof out.text === "string" ? out.text.trim() : ""
    return {
      id: `s${s.seq}`,
      kind: s.isError ? "danger" : "info",
      title: S.model(round),
      at: s.startedAt,
      summary: s.isError
        ? S.error(failText(String(out.error ?? "")))
        : tools.length
          ? S.calls(tools.map((t) => A.evidence.tool[t] ?? t).join(" · "))
          : S.wrote,
      ...(text && tools.length
        ? {
            body: (
              <Prose>
                <p>{text}</p>
              </Prose>
            ),
          }
        : {}),
    }
  }
  const name = A.evidence.tool[s.tool ?? ""] ?? s.tool ?? "—"
  return {
    id: `s${s.seq}`,
    kind: s.isError ? "danger" : "success",
    title: name,
    at: s.startedAt,
    summary: toolSummary(s),
    body: (
      <Stack gap="item">
        <CodeBlock
          lang="json"
          copyLabel={`${name} ${S.input} ${COPY.screens.job.copy}`}
        >
          {json(s.input)}
        </CodeBlock>
        <CodeBlock lang="json" copyLabel={`${name} ${R.copyOutput}`}>
          {json(s.output)}
        </CodeBlock>
      </Stack>
    ),
  }
}

/** 제안 하나 → 결정 · 실행 칸 */
function decisionEntries(p: ProposalView): Entry[] {
  const out: Entry[] = []
  if (p.status === "pending")
    out.push({
      id: `d${p.id}`,
      kind: "info",
      title: S.decision,
      at: null,
      summary: S.waiting,
    })
  else if (p.status === "expired")
    // 근거 날로 만료한 제안은 그 까닭 · 그때 시각(옛 줄은 시각이 없어 「—」) — 24시간 만료 예정 시각을 쓰지 않음(R-366)
    out.push({
      id: `d${p.id}`,
      kind: "warning",
      title: S.decision,
      at: p.result?.superseded ? (p.result.supersededAt ?? null) : p.expiresAt,
      summary: p.result?.superseded
        ? S.superseded(
            dateText(p.result.superseded, {
              style: "monthDay",
              today: p.createdAt,
            }),
          )
        : S.expired,
    })
  else if (p.status === "rejected")
    out.push({
      id: `d${p.id}`,
      kind: "info",
      title: S.decision,
      at: p.decidedAt,
      summary: [
        S.rejectedBy(p.decidedBy ?? "—", at(p.decidedAt)),
        ...(p.decisionNote ? [S.rejectNote(p.decisionNote)] : []),
      ].join(" · "),
    })
  else {
    out.push({
      id: `d${p.id}`,
      kind: "success",
      title: S.decision,
      at: p.decidedAt,
      summary: S.approvedBy(p.decidedBy ?? "—", at(p.decidedAt)),
    })
    const r = p.result ?? {}
    const reqId = r.mediaRequestId ?? null
    out.push({
      id: `x${p.id}`,
      kind:
        p.status === "executed"
          ? "success"
          : p.status === "failed"
            ? "danger"
            : "warning",
      title: S.execute,
      at: p.executedAt ?? p.decidedAt,
      summary:
        p.status === "executed"
          ? [
              A.result.executed(man(r.after ?? p.proposedWon)),
              ...(r.restored ? [A.proposal.restored(at(r.restored.at))] : []),
            ].join(" · ")
          : p.status === "failed"
            ? p.errorType === "budget_changed"
              ? A.result.budget_changed
              : A.result.media_error
            : A.result.unknown,
      body: (
        <DetailList
          items={[
            {
              label: S.budget,
              value: S.beforeAfter(
                man(r.before ?? p.currentWon),
                man(
                  r.after ??
                    (p.status === "executed" ? p.proposedWon : p.currentWon),
                ),
              ),
            },
            ...(reqId
              ? [
                  {
                    label: S.requestId,
                    value: (
                      <Row gap="tight" align="center">
                        <span>{reqId}</span>
                        <CopyButton
                          value={reqId}
                          label={COPY.screens.job.copy}
                          accessibleLabel={R.copyRequest}
                          size="sm"
                        />
                      </Row>
                    ),
                  },
                ]
              : []),
          ]}
        />
      ),
    })
  }
  return out
}

/** 실행 → 시간줄(질문 → 단계 → 답 · 실패 → 제안 · 결정 · 실행) */
export function timeline(
  run: RunView,
  card: (p: ProposalView) => ReactNode,
): Entry[] {
  let round = 0
  const out: Entry[] = [
    {
      id: "q",
      kind: "info",
      title: S.question,
      at: run.startedAt,
      summary: `${run.question} — ${run.operatorName}`,
    },
    ...run.steps.map((s) => stepEntry(s, s.kind === "model" ? ++round : round)),
  ]
  if (run.status === "done" && run.answer)
    out.push({
      id: "a",
      kind: "success",
      title: S.answer,
      at: run.finishedAt,
      summary: S.wrote,
      body: (
        <Prose>
          {run.answer
            .split("\n")
            .filter((l) => l.trim())
            .map((l, i) => (
              <p key={i}>{l}</p>
            ))}
        </Prose>
      ),
    })
  if (run.status === "failed")
    out.push({
      id: "f",
      kind: "danger",
      title: A.history.state.failed,
      at: run.finishedAt,
      summary: failText(run.errorType),
    })
  for (const p of run.proposals) {
    out.push({
      id: `p${p.id}`,
      kind: "info",
      title: S.proposal,
      at: p.createdAt,
      summary: `${p.sourceName} · ${p.campaignName} — ${A.proposal.daily} ${S.beforeAfter(man(p.currentWon), man(p.proposedWon))}`,
      body: card(p),
    })
    out.push(...decisionEntries(p))
  }
  return out
}

function Body({ run, role }: { run: RunView; role: "admin" | "viewer" }) {
  const router = useRouter()
  // 목록(lib/agent/history.ts)과 같은 기준 — 이 실행이 만든 첫 제안 · 없으면 실행 상태(다시 보인 다른 실행의 제안은 세지 않음 — 블랙박스 채점 1회차)
  const own = ownProposal(run)
  const badge = own ? PROPOSAL_BADGE[own.status] : RUN_BADGE[run.status]
  const took =
    run.finishedAt === null
      ? "—"
      : R.took(
          (
            (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) /
            1000
          ).toFixed(1),
        )
  const entries = timeline(run, (p) => (
    <ProposalCard p={p} role={role} inRun onChanged={() => router.refresh()} />
  ))
  return (
    <Stack gap="card">
      <DetailList
        items={[
          {
            label: R.fields.state,
            value: <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>,
          },
          { label: R.fields.asker, value: run.operatorName },
          { label: R.fields.at, value: at(run.startedAt) },
          { label: R.fields.mode, value: A.mode.label[run.mode] },
          { label: R.fields.model, value: run.model ?? "—" },
          { label: R.fields.took, value: took },
          {
            label: R.fields.usage,
            value:
              run.mode === "live"
                ? R.usage(
                    run.inputTokens.toLocaleString("ko-KR"),
                    run.outputTokens.toLocaleString("ko-KR"),
                  )
                : R.noUsage,
          },
          {
            label: R.fields.id,
            value: (
              <Row gap="tight" align="center">
                <span>{run.id}</span>
                <CopyButton
                  value={run.id}
                  label={COPY.screens.job.copy}
                  accessibleLabel={R.copyId}
                  size="sm"
                />
              </Row>
            ),
          },
        ]}
      />
      <Stack gap="item">
        <SectionHead title={R.steps} level={3} />
        {entries.map((e) => (
          <Stack key={e.id} gap="tight">
            <Row gap="tight" align="center">
              <StatusIcon kind={e.kind} size={16} />
              <strong>{e.title}</strong>
              {e.at ? <span>{at(e.at)}</span> : null}
            </Row>
            {e.body && e.id.startsWith("s") ? (
              <Disclosure title={e.summary}>{e.body}</Disclosure>
            ) : (
              <>
                <Prose>
                  <p>{e.summary}</p>
                </Prose>
                {e.body ?? null}
              </>
            )}
          </Stack>
        ))}
        {run.status === "done" && run.proposals.length === 0 ? (
          <EmptyState variant="line" title={R.noProposal} />
        ) : null}
      </Stack>
      {run.proposals
        .filter((p) => p.status === "approved")
        .map((p) => (
          <RecheckBar
            key={p.id}
            proposalId={p.id}
            role={role}
            onChanged={() => router.refresh()}
          />
        ))}
    </Stack>
  )
}

export function RunDrawer({
  run,
  loading,
  role,
  onClose,
}: {
  run: DrawerRun | null
  /** 다른 줄을 눌러 서버 응답을 기다리는 중 */
  loading: boolean
  role: "admin" | "viewer"
  onClose: () => void
}) {
  const router = useRouter()
  const title = run && "id" in run && !loading ? run.question : A.history.title
  return (
    <Drawer
      title={title}
      placement="right"
      size="panel"
      isOpen={run !== null || loading}
      onOpenChange={(o) => (o ? undefined : onClose())}
      closeLabel={A.close}
      // 주소가 열림의 기준 — kui 기본(안의 링크를 누르면 닫힘)이 onClose의 주소 이동으로 링크 이동을 덮지 않게(R-328)
      closeOnLink={false}
    >
      {loading || run === null ? (
        <SkeletonGroup label={R.loading}>
          <Stack>
            <Skeleton shape="line" width="30%" />
            <Skeleton lines={6} />
            <Skeleton shape="box" />
          </Stack>
        </SkeletonGroup>
      ) : "notFound" in run ? (
        <EmptyState variant="line" title={R.notFound} />
      ) : "loadError" in run ? (
        <ErrorState
          variant="block"
          title={R.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      ) : (
        <Body key={run.id} run={run} role={role} />
      )}
    </Drawer>
  )
}
