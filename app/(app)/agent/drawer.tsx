"use client"
// SC-2.1 AI 질문 서랍 — 고른 시안 W12(app/design/sian/screens/w12-agent.tsx ProposalSian · 와이어프레임 ask/proposal)
// 모드 띠(늘 보임) → 빈 서랍이면 제안 질문 셋 → 대화(질문 · 답 — 도는 동안 도구 단계 이름) → 답마다 근거 표 · 접힌 「쓴 지표 · 기간 · 조건」
// · 근거에 없는 숫자 옆 표시 → 제안 카드(셋까지 · 구분선) → 입력 칸 · [새 대화 · 보내기]
// - 3초마다 다시 읽는다(readAgentRun) — 서버가 60초 + 30초가 지나도 도는 실행을 timeout으로 끝내므로 읽기도 끝난다
// - 실패는 그 답 자리에 「AI를 부르지 못했습니다」 + 오류 유형 + 다시 묻기(모의 답으로 바꾸지 않음 — REQ-19)
// - 대화는 서랍을 닫아도 그 탭(sessionStorage)에 남고 「새 대화」로 비운다 · 한 대화 20번까지
// - 견본 쪽(sample)은 저장 · 다시 읽기 없이 받은 대화를 그대로 그린다
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  CodeBlock,
  Conversation,
  ConversationMessage,
  DataTable,
  Disclosure,
  Divider,
  Drawer,
  EmptyState,
  Prose,
  Stack,
  StatusBadge,
  TextArea,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { QUESTION_MAX } from "@/lib/agent/config.mjs"
import type { RunView } from "@/lib/agent/runs"
import { askAgent, readAgentRun } from "@/app/(app)/client-actions"
import { evidenceRow } from "./format"
import { ProposalCard, type DialogSample } from "./proposal-card"

const A = COPY.screens.agent
const TURN_MAX = 20
const POLL_MS = 3000
const STORE = "agent-conversation"

export type Turn = {
  runId: string | null
  question: string
  run: RunView | null
  /** 다시 읽기에 실패(잠시 뒤 다시 읽음) */
  readError?: boolean
}

export type AskSample = {
  turns: Turn[]
  inputError?: string
  /** 보내는 중(입력 칸 잠김) */
  sending?: boolean
  dialog?: DialogSample
  already?: boolean
}

type Stored = { conversationId: string | null; turns: Turn[] }

function load(): Stored {
  if (typeof window === "undefined") return { conversationId: null, turns: [] }
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as {
      conversationId?: unknown
      runs?: unknown
    } | null
    const runs = Array.isArray(v?.runs) ? v.runs : []
    return {
      conversationId:
        typeof v?.conversationId === "string" ? v.conversationId : null,
      turns: runs
        .filter(
          (r): r is { runId: string; question: string } =>
            typeof r?.runId === "string" && typeof r?.question === "string",
        )
        .slice(-TURN_MAX)
        .map((r) => ({ runId: r.runId, question: r.question, run: null })),
    }
  } catch {
    return { conversationId: null, turns: [] }
  }
}

/** 도는 동안 진행 줄 — 마지막 단계가 도구를 부른 모델이면 그 도구, 아니면 「생각하는 중」 */
export function pendingLabel(run: RunView | null) {
  const last = run?.steps.at(-1)
  if (last?.kind === "model") {
    const tools = (last.output as { tools?: unknown } | null)?.tools
    const name = Array.isArray(tools) ? tools.at(-1) : null
    if (typeof name === "string" && name in A.step)
      return A.step[name as keyof typeof A.step]
  }
  return A.step.model
}

const isDigit = (c: string | undefined) => !!c && /[\d,.]/.test(c)

/** 답 글의 근거 없는 숫자 옆에 표시를 붙인다(글 그대로 찾음 · 앞뒤가 숫자면 다른 숫자의 일부라 건너뜀) */
export function markUnverified(text: string, list: readonly string[]) {
  const out: ReactNode[] = []
  let rest = text
  let k = 0
  for (;;) {
    let best: { i: number; s: string } | null = null
    for (const s of list) {
      let from = 0
      for (;;) {
        const i = rest.indexOf(s, from)
        if (i < 0) break
        if (!isDigit(rest[i - 1]) && !isDigit(rest[i + s.length])) {
          if (!best || i < best.i) best = { i, s }
          break
        }
        from = i + 1
      }
    }
    if (!best) break
    const end = best.i + best.s.length
    out.push(rest.slice(0, end))
    out.push(
      <StatusBadge key={`u${k++}`} tone="warning">
        {A.evidence.unverified}
      </StatusBadge>,
    )
    rest = rest.slice(end)
  }
  out.push(rest)
  return out
}

type EvRow = ReturnType<typeof evidenceRow> & { id: string }
const EV_COLS: Column<EvRow>[] = [
  {
    id: "metric",
    label: A.evidence.metric,
    cell: (r) => r.metric,
    isRowHeader: true,
  },
  { id: "period", label: A.evidence.period, cell: (r) => r.period },
  { id: "brand", label: A.evidence.brand, cell: (r) => r.brand },
  {
    id: "value",
    label: A.evidence.value,
    cell: (r) => r.value,
    isNumeric: true,
    isNowrap: true,
  },
]

/** 답 한 칸 — 글 · 근거 표 · 쓴 지표 · 기간 · 조건 */
function Answer({ run }: { run: RunView }) {
  const lines = (run.answer ?? "").split("\n").filter((l) => l.trim())
  const tools = run.steps.filter((s) => s.kind === "tool")
  return (
    <Stack gap="item">
      <Prose>
        {lines.map((l, i) => (
          <p key={i}>{markUnverified(l, run.unverified)}</p>
        ))}
      </Prose>
      {run.evidence.length > 0 ? (
        <DataTable
          label={A.evidence.table}
          variant="flush"
          columns={EV_COLS}
          rows={run.evidence.map((e, i) => ({
            id: String(i),
            ...evidenceRow(e),
          }))}
          empty={<EmptyState variant="line" title={A.evidence.none} />}
        />
      ) : null}
      {tools.length > 0 ? (
        <Disclosure title={A.evidence.used}>
          <Stack gap="item">
            {tools.map((s) => (
              <CodeBlock
                key={s.seq}
                lang="json"
                copyLabel={`${A.evidence.tool[s.tool ?? ""] ?? s.tool} ${A.run.copyOutput}`}
              >
                {`// ${A.evidence.tool[s.tool ?? ""] ?? s.tool}\n${JSON.stringify(s.input, null, 2)}`}
              </CodeBlock>
            ))}
          </Stack>
        </Disclosure>
      ) : null}
    </Stack>
  )
}

const MODEL_FAIL = new Set([
  "model_auth",
  "model_rate_limited",
  "model_unavailable",
  "model_error",
])

/** 실패한 답 — 오류 유형 + 다시 묻기 */
function Failed({
  run,
  onRetry,
  isDisabled,
}: {
  run: RunView
  onRetry: () => void
  isDisabled: boolean
}) {
  const type = run.errorType ?? "model_error"
  const name = A.failed.type[type as keyof typeof A.failed.type] ?? type
  return (
    <Stack gap="item">
      <Alert
        tone="danger"
        title={`${MODEL_FAIL.has(type) ? A.failed.title : A.failed.unfinished}(${name})`}
      />
      <ButtonGroup align="start">
        <Button variant="outline" onPress={onRetry} isDisabled={isDisabled}>
          {A.failed.retry}
        </Button>
      </ButtonGroup>
    </Stack>
  )
}

export type AgentDrawerProps = {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  mode: "mock" | "live"
  role: "admin" | "viewer"
  /** 견본 쪽만 — 받은 대화를 그린다(저장 · 다시 읽기 없음) */
  sample?: AskSample
}

export function AgentDrawer({
  isOpen,
  onOpenChange,
  mode,
  role,
  sample,
}: AgentDrawerProps) {
  const [state, setState] = useState<Stored>(() =>
    sample ? { conversationId: null, turns: sample.turns } : load(),
  )
  const [text, setText] = useState("")
  const [inputError, setInputError] = useState<string | null>(
    sample?.inputError ?? null,
  )
  const [sending, setSending] = useState(sample?.sending === true)
  const turns = state.turns
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  // 탭에 남긴다(실행 ID · 질문만 — 답은 다시 읽음)
  useEffect(() => {
    if (sample) return
    sessionStorage.setItem(
      STORE,
      JSON.stringify({
        conversationId: state.conversationId,
        runs: state.turns
          .filter((t) => t.runId)
          .map((t) => ({ runId: t.runId, question: t.question })),
      }),
    )
  }, [state, sample])

  /** 실행 하나를 다시 읽어 그 칸에 넣는다 */
  const reread = useCallback(async (runId: string) => {
    let next: Partial<Turn> | "gone"
    try {
      const r = await readAgentRun({ runId })
      // 찾을 수 없음(다른 고객사로 다시 로그인한 탭 · 지워진 실행)은 대화에서 뺀다 — 계속 다시 읽지 않게
      next = r.ok
        ? { run: r.data, readError: false }
        : r.code === "NOT_FOUND"
          ? "gone"
          : { readError: true }
    } catch {
      next = { readError: true }
    }
    if (!live.current) return
    setState((s) => {
      if (next === "gone") {
        const turns = s.turns.filter((t) => t.runId !== runId)
        return {
          conversationId: turns.length ? s.conversationId : null,
          turns,
        }
      }
      const patch = next
      return {
        ...s,
        turns: s.turns.map((t) => (t.runId === runId ? { ...t, ...patch } : t)),
      }
    })
  }, [])

  // 끝나지 않은 실행을 3초마다 다시 읽는다(처음 연 서랍은 바로 · 서랍이 닫혀 있으면 읽지 않음)
  const waiting = turns
    .filter((t) => t.runId && (!t.run || t.run.status === "running"))
    .map((t) => t.runId as string)
  const waitKey = waiting.join(",")
  const loaded = turns.some((t) => t.run)
  useEffect(() => {
    if (sample || !waitKey || !isOpen) return
    const ids = waitKey.split(",")
    const t = setTimeout(
      () => {
        for (const id of ids) void reread(id)
      },
      loaded ? POLL_MS : 0,
    )
    return () => clearTimeout(t)
    // 다시 읽은 결과(state)가 바뀔 때마다 다음 차례를 건다
  }, [sample, waitKey, loaded, reread, state, isOpen])

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q) return
    if ([...q].length > QUESTION_MAX) {
      setInputError(A.input.tooLong)
      return
    }
    if (turns.length >= TURN_MAX) return
    setInputError(null)
    setSending(true)
    try {
      const r = await askAgent({
        question: q,
        ...(state.conversationId
          ? { conversationId: state.conversationId }
          : {}),
      })
      if (!r.ok) {
        setInputError(r.message)
        return
      }
      setState((s) => ({
        conversationId: r.data.conversationId,
        turns: [...s.turns, { runId: r.data.runId, question: q, run: null }],
      }))
      setText("")
    } catch {
      setInputError(A.sendFailed)
    } finally {
      setSending(false)
    }
  }

  const fresh = () => {
    setState({ conversationId: null, turns: [] })
    setInputError(null)
    setText("")
  }

  const busy = sending || waiting.length > 0
  const full = turns.length >= TURN_MAX

  return (
    <Drawer
      title={A.title}
      placement="right"
      size="panel"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      closeLabel={A.close}
    >
      <Stack gap="card">
        <Alert
          tone={mode === "live" ? "warning" : "info"}
          title={A.mode[mode]}
        />
        {turns.length === 0 ? (
          <Stack gap="item">
            <Prose>
              <p>{A.input.placeholder}</p>
            </Prose>
            <Stack gap="tight">
              {A.suggestions.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  onPress={() => void ask(q)}
                  isDisabled={busy}
                >
                  {q}
                </Button>
              ))}
            </Stack>
          </Stack>
        ) : null}
        {turns.map((t, i) => {
          const run = t.run
          const pending = !run || run.status === "running"
          return (
            <Stack key={t.runId ?? i} gap="card">
              {i > 0 ? <Divider /> : null}
              <Conversation label={`${A.conversation} ${i + 1}`}>
                <ConversationMessage align="end" author={A.me}>
                  {t.question}
                </ConversationMessage>
                <ConversationMessage
                  align="start"
                  author={A.ai}
                  isPending={pending}
                  pendingLabel={pendingLabel(run)}
                >
                  {run && run.status === "done" ? (
                    <Answer run={run} />
                  ) : run && run.status === "failed" ? (
                    <Failed
                      run={run}
                      onRetry={() => void ask(t.question)}
                      isDisabled={busy || full}
                    />
                  ) : null}
                </ConversationMessage>
              </Conversation>
              {t.readError && pending ? (
                <Alert tone="warning" title={A.readFailed} />
              ) : null}
              {run && !pending
                ? run.proposals.map((p, j) => (
                    <Stack key={p.id} gap="card">
                      {j > 0 ? <Divider /> : null}
                      <ProposalCard
                        p={p}
                        role={role}
                        onChanged={() => {
                          if (t.runId && !sample) void reread(t.runId)
                        }}
                        {...(sample?.dialog && j === 0
                          ? { dialog: sample.dialog }
                          : {})}
                        {...(sample?.already && j === 0
                          ? { already: true }
                          : {})}
                      />
                    </Stack>
                  ))
                : null}
            </Stack>
          )
        })}
        {full ? <Alert tone="info" title={A.turnLimit} /> : null}
        <TextArea
          label={A.input.label}
          rows={2}
          value={text}
          onChange={(v) => {
            setText(v)
            if (inputError) setInputError(null)
          }}
          placeholder={A.input.placeholder}
          description={A.input.privacy}
          isDisabled={busy || full}
          {...(inputError ? { errorMessage: inputError } : {})}
        />
        <ButtonGroup align="end">
          <Button
            variant="outline"
            onPress={fresh}
            isDisabled={sending || turns.length === 0}
          >
            {A.newChat}
          </Button>
          <Button
            variant="primary"
            isPending={busy}
            isDisabled={full || !text.trim()}
            onPress={() => void ask(text)}
          >
            {A.input.send}
          </Button>
        </ButtonGroup>
      </Stack>
    </Drawer>
  )
}
