"use client"

// W12 시안 — 승인형 에이전트(SC-2.4 제안 카드 · SC-2.5 승인 확인 창 · SC-10 기록 목록 · SC-10.1 기록 한 건).
// 구조는 와이어프레임 W12(app/design/wire/ask/proposal · ask/approve · agent · agent/run), 모양은 시안 B · 팔레트 2.
// 서랍 · 창 안은 패널을 겹치지 않는다 — 제안 카드는 테두리 묶음(DetailList boxed)과 구분선으로 나눈다.
// 디자인 시스템 규칙이 빈도와 다른 곳: 단추 묶음은 주 단추가 끝(ButtonGroup) · 확인 창 제목은 질문(ConfirmDialog)
import { useState } from "react"
import {
  Alert,
  Button,
  ButtonGroup,
  CodeBlock,
  ConfirmDialog,
  Conversation,
  ConversationMessage,
  DataTable,
  DetailList,
  Disclosure,
  Divider,
  Drawer,
  EmptyState,
  FilterBar,
  FilterPick,
  ListPage,
  Pagination,
  Prose,
  Row,
  SectionHead,
  Stack,
  StatusBadge,
  StatusIcon,
  Tag,
  TextArea,
  TextLink,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import SalesScreen from "./sales"
import type { ViewState } from "../states"
import {
  LONG_CAMPAIGN,
  PROPOSALS,
  REQUEST_ID,
  RUNS,
  RUNS_TOTAL,
  STEPS,
  man,
  pctOf,
  ratioOf,
  won,
  type Decision,
  type Outcome,
  type Proposal,
  type RunRow,
} from "../w12-data"
import { NotApplicable, NotFoundBlock, RetryBlock, noop } from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }

const A = COPY.screens.agent

const DECISION: Record<
  Decision,
  { label: string; tone: "info" | "success" | "neutral" | "warning" }
> = {
  pending: { label: A.proposal.status.pending, tone: "info" },
  approved: { label: "승인", tone: "success" },
  rejected: { label: A.proposal.status.rejected, tone: "neutral" },
  expired: { label: A.proposal.status.expired, tone: "neutral" },
}

const OUTCOME: Record<
  Outcome,
  { label: string; tone: "success" | "danger" | "warning" }
> = {
  executed: { label: A.proposal.status.executed, tone: "success" },
  media_error: { label: "매체 오류", tone: "danger" },
  budget_changed: { label: "그사이 바뀜", tone: "warning" },
  unknown: { label: A.proposal.status.approved, tone: "warning" },
}

/** 카드 끝 — 처리 전에는 [거절 · 승인] · 처리 뒤에는 단추 자리가 결과 글로(17 Linear 꼴) */
type CardEnd =
  | "buttons"
  | "viewer"
  | "executed"
  | "media_error"
  | "budget_changed"
  | "already"

function ProposalCard({
  p,
  end,
  base,
  long,
}: {
  p: Proposal
  end: CardEnd
  base: string
  long?: boolean
}) {
  const badge =
    end === "executed"
      ? OUTCOME.executed
      : end === "media_error" || end === "budget_changed"
        ? { label: A.proposal.status.failed, tone: "danger" as const }
        : end === "already"
          ? DECISION.expired
          : DECISION.pending
  return (
    <Stack gap="item">
      <SectionHead
        level={4}
        title={long ? LONG_CAMPAIGN : p.campaign}
        description={`${p.media} · ${p.campaignId}`}
        action={<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
      />
      <Prose>
        <p>
          일 예산을 {man(p.current)}에서 {man(p.proposed)}으로 줄이자고
          제안합니다.
        </p>
      </Prose>
      <DetailList
        variant="boxed"
        items={[
          { label: A.proposal.current, value: won(p.current) },
          {
            label: A.proposal.proposed,
            value: <strong>{won(p.proposed)}</strong>,
            note: `지금보다 ${pctOf(p)}`,
          },
          { label: "어제 광고비", value: won(p.yesterday) },
          { label: "앞 7일 평균", value: won(p.avg7) },
          { label: "배수", value: `${ratioOf(p)}배` },
        ]}
      />
      <Row gap="tight" align="center">
        <Tag>최근 7일 기준</Tag>
        <Tag>하루 광고비 {man(p.current - p.proposed)} 줄어듦</Tag>
      </Row>
      {end === "buttons" ? (
        <ButtonGroup align="start" stackNarrow>
          <Button variant="outline" onPress={noop}>
            {A.proposal.reject}
          </Button>
          <Button variant="primary" onPress={noop}>
            {A.proposal.approve}
          </Button>
        </ButtonGroup>
      ) : end === "viewer" ? (
        <Alert tone="info" title={A.proposal.viewer} />
      ) : end === "executed" ? (
        <Alert
          tone="success"
          title={A.result.executed(man(p.proposed))}
          description={A.proposal.done(
            "관리자 A",
            "09:20",
            man(p.current),
            man(p.proposed),
          )}
        />
      ) : end === "media_error" ? (
        <Alert
          tone="danger"
          title={A.result.media_error}
          description="매체 예산은 그대로입니다. 잠시 뒤 다시 물어 새 제안을 받으세요."
        />
      ) : end === "budget_changed" ? (
        <Alert
          tone="warning"
          title={A.result.budget_changed}
          description={`매체 예산이 지금 ${man(p.current + 50000)}입니다. 다시 물어 새 제안을 받으세요.`}
        />
      ) : (
        <Alert
          tone="warning"
          title={A.proposal.already}
          description="다른 관리자가 먼저 처리했거나 24시간이 지났습니다."
        />
      )}
      <TextLink href={`${base}/agent/run`} variant="sub">
        근거 자세히 — {A.proposal.history}
      </TextLink>
    </Stack>
  )
}

/** SC-2.1 서랍 + SC-2.4 제안 카드 */
export function ProposalSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  const ends: Record<ViewState, CardEnd> = {
    base: "buttons",
    empty: "buttons",
    loading: "buttons",
    success: "executed",
    rejected: "already",
    error: "media_error",
    forbidden: "viewer",
    many: "buttons",
    long: "buttons",
  }
  const cards =
    s === "empty" || s === "loading"
      ? []
      : s === "many"
        ? PROPOSALS
        : s === "error"
          ? PROPOSALS.slice(0, 1)
          : PROPOSALS.slice(0, s === "base" || s === "long" ? 2 : 1)
  return (
    <>
      <SalesScreen base={p.base} table={p.table} state="base" />
      <Drawer
        title={A.title}
        placement="right"
        size="panel"
        isOpen={open}
        onOpenChange={setOpen}
        closeLabel={A.close}
      >
        <Stack gap="card">
          <Alert tone="info" title={A.mode.mock} />
          <Conversation label="AI에게 묻기">
            <ConversationMessage align="end" author="나">
              {A.suggestions[2]}
            </ConversationMessage>
            <ConversationMessage
              align="start"
              author="AI"
              isPending={s === "loading"}
              pendingLabel={A.step.find_spikes}
            >
              <Prose>
                <p>
                  {s === "empty"
                    ? A.noSpike
                    : `어제(12월 20일) 광고비가 기준을 넘은 캠페인이 ${cards.length}개 있습니다. 제안 ${cards.length}건을 만들었습니다.`}
                </p>
              </Prose>
            </ConversationMessage>
          </Conversation>
          {cards.map((c, i) => (
            <Stack key={c.id} gap="card">
              {i > 0 ? <Divider /> : null}
              <ProposalCard
                p={c}
                end={s === "error" && i === 1 ? "budget_changed" : ends[s]}
                base={p.base}
                long={s === "long" && i === 0}
              />
            </Stack>
          ))}
          <TextArea
            label={A.input.label}
            rows={2}
            placeholder={A.input.placeholder}
            description={A.input.privacy}
            {...(s === "loading" ? { isDisabled: true } : {})}
          />
          <ButtonGroup align="end">
            <Button variant="primary" isPending={s === "loading"}>
              {A.input.send}
            </Button>
          </ButtonGroup>
        </Stack>
      </Drawer>
    </>
  )
}

/** SC-2.5 승인 확인 창 — 카드 「승인」 뒤(2단계 1차 3/3) */
export function ApproveSian(p: Props) {
  const s = p.state
  const pr = PROPOSALS[0] as Proposal
  if (s === "success" || s === "forbidden" || s === "empty" || s === "many")
    return (
      <>
        <Stack gap="card">
          <NotApplicable
            state={s}
            reason={
              s === "success"
                ? "성공하면 창이 닫히고 결과는 제안 카드 자리 글로 보입니다(제안 카드 시안의 「성공」)."
                : s === "forbidden"
                  ? "조회자는 승인 단추가 없어 이 창을 열 수 없습니다(제안 카드 시안의 「권한 없음」)."
                  : "확인 창은 제안 한 건만 다룹니다."
            }
          />
        </Stack>
        <ProposalSian {...p} />
      </>
    )
  return (
    <>
      <SalesScreen base={p.base} table={p.table} state="base" />
      <ConfirmDialog
        defaultOpen
        title={A.confirm.title}
        icon={null}
        tone="primary"
        action={A.confirm.action}
        pendingLabel={A.confirm.pending}
        cancel={A.confirm.cancel}
        isPending={s === "loading"}
        busyNote={s === "loading" ? "매체에 예산 바꾸기를 요청했습니다" : null}
        error={
          s === "error"
            ? {
                title: A.result.media_error,
                detail: "매체 예산은 그대로입니다.",
              }
            : s === "rejected"
              ? {
                  title: A.proposal.already,
                  detail: "창을 닫으면 카드 상태를 새로 읽습니다.",
                }
              : null
        }
        notes={[A.confirm.warn, "되돌리려면 매체에서 예산을 다시 바꾸세요."]}
        onConfirm={noop}
      >
        <Stack gap="item">
          <Prose>
            <p>
              {pr.media} · {s === "long" ? LONG_CAMPAIGN : pr.campaign}
            </p>
          </Prose>
          <DetailList
            variant="boxed"
            items={[
              { label: A.proposal.current, value: won(pr.current) },
              {
                label: "바꿀 일 예산",
                value: <strong>{won(pr.proposed)}</strong>,
                note: `지금보다 ${pctOf(pr)}`,
              },
            ]}
          />
        </Stack>
      </ConfirmDialog>
    </>
  )
}

function RunsTable({
  rows,
  table,
  base,
  loading,
}: {
  rows: readonly RunRow[]
  table: "card" | "flush"
  base: string
  loading?: boolean
}) {
  const cols: Column<RunRow>[] = [
    { id: "at", label: "시각", cell: (r) => r.at, isNowrap: true },
    { id: "asker", label: "물은 사람", cell: (r) => r.asker, isNowrap: true },
    { id: "question", label: "질문", cell: (r) => r.question },
    {
      id: "proposal",
      label: "제안(일 예산)",
      cell: (r) =>
        r.proposal ? (
          <span>
            {r.proposal.campaign} · {man(r.proposal.current)} →{" "}
            {man(r.proposal.proposed)}
          </span>
        ) : (
          "—"
        ),
    },
    {
      id: "decision",
      label: "결정",
      cell: (r) =>
        r.decision ? (
          <StatusBadge tone={DECISION[r.decision].tone}>
            {DECISION[r.decision].label}
          </StatusBadge>
        ) : (
          "—"
        ),
      isNowrap: true,
    },
    {
      id: "decider",
      label: "결정한 사람",
      cell: (r) => r.decider ?? "—",
      isNowrap: true,
    },
    {
      id: "outcome",
      label: "실행 결과",
      cell: (r) =>
        r.outcome ? (
          <StatusBadge tone={OUTCOME[r.outcome].tone}>
            {OUTCOME[r.outcome].label}
          </StatusBadge>
        ) : (
          "—"
        ),
      isNowrap: true,
    },
    {
      id: "open",
      label: "자세히",
      cell: (r) => (
        <TextLink href={`${base}/agent/run?run=${r.id}`} variant="cell">
          보기
        </TextLink>
      ),
      isNowrap: true,
    },
  ]
  return (
    <DataTable
      label="에이전트 기록"
      variant={table}
      columns={cols}
      rows={loading ? [] : rows}
      isLoading={loading}
      skeletonRows={6}
      empty={<EmptyState variant="line" title={A.history.empty} />}
      minWidth={960}
    />
  )
}

/** SC-10 에이전트 기록 목록 */
export function AgentListSian(p: Props & { runs?: readonly RunRow[] }) {
  const s = p.state
  const runs = p.runs ?? RUNS
  const rows =
    s === "long"
      ? runs.map((r, i) =>
          i === 0 && r.proposal
            ? {
                ...r,
                question: `${r.question} 겨울 시즌 한정 협업 라인과 해외 직구 전용관을 빼고 매체 G · M을 함께 봐 줘`,
                proposal: { ...r.proposal, campaign: LONG_CAMPAIGN },
              }
            : r,
        )
      : runs
  return (
    <ListPage
      width="full"
      header={{ title: A.history.title, description: A.history.description }}
      notice={
        s === "success" ? (
          <NotApplicable
            state={s}
            reason="기록 목록은 보기만 하는 쪽입니다 — 결과 모름 다시 확인은 한 건 서랍에서."
          />
        ) : s === "forbidden" ? (
          <Alert
            tone="info"
            title="조회자로 보고 있습니다"
            description="기록은 볼 수 있고, 승인 · 거절 · 결과 확인은 관리자만 할 수 있습니다."
          />
        ) : s === "rejected" ? (
          <NotApplicable
            state={s}
            reason="거르기에 틀린 값을 넣을 칸이 없습니다(고르기만)."
          />
        ) : s === "base" ? (
          <Alert tone="warning" title={A.history.unknownBand(1)} />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "에이전트 기록을 불러오는 중" } }
        : {})}
    >
      {s === "error" ? (
        <RetryBlock title={A.history.error} />
      ) : (
        <Stack gap="card">
          <FilterBar label="기록 거르기">
            <FilterPick
              label="상태"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "상태 전체" },
                { value: "pending", label: "대기 1" },
                { value: "executed", label: "실행됨" },
                { value: "failed", label: "실패 · 결과 모름" },
                { value: "rejected", label: "거절 · 만료" },
                { value: "none", label: "제안 없음" },
              ]}
            />
            <FilterPick
              label="물은 사람"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "모든 사람" },
                { value: "a", label: "관리자 A" },
                { value: "b", label: "관리자 B" },
                { value: "c", label: "조회자 C" },
              ]}
            />
            <FilterPick
              label="기간"
              clearable={false}
              defaultValue="7"
              options={[
                { value: "7", label: "최근 7일" },
                { value: "30", label: "최근 30일" },
              ]}
            />
          </FilterBar>
          <RunsTable
            rows={s === "empty" ? [] : rows}
            table={p.table}
            base={p.base}
            loading={s === "loading"}
          />
          {s === "many" ? (
            <Pagination
              page={1}
              size={20}
              total={RUNS_TOTAL}
              hrefFor={(n) => `${p.base}/agent?state=many&page=${n}`}
              label="기록 쪽"
            />
          ) : null}
        </Stack>
      )}
    </ListPage>
  )
}

/** SC-10.1 에이전트 기록 한 건 — 목록 위 오른쪽 서랍 · 세로 시간줄 · 단계 제자리 펼침 */
export function AgentRunSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  const last = STEPS.length - 1
  const steps = STEPS.map((st, i) =>
    i !== last
      ? st
      : s === "error"
        ? { ...st, summary: A.result.media_error, tone: "danger" as const }
        : s === "base"
          ? { ...st, summary: A.result.unknown, tone: "warning" as const }
          : st,
  )
  return (
    <>
      <AgentListSian
        {...p}
        // 뒤 목록의 r7 줄도 서랍의 실행 결과와 같게(성공 = 실행됨 · 오류 = 매체 오류)
        runs={
          s === "success" || s === "error"
            ? RUNS.map((r) =>
                r.id === "r7"
                  ? {
                      ...r,
                      outcome: s === "success" ? "executed" : "media_error",
                    }
                  : r,
              )
            : RUNS
        }
        state={
          s === "loading" || s === "error"
            ? "base"
            : s === "rejected"
              ? "base"
              : s
        }
      />
      <Drawer
        title={
          s === "long"
            ? `${A.suggestions[2]} ${LONG_CAMPAIGN}만 빼고 봐 줘`
            : A.suggestions[2]
        }
        placement="right"
        size="panel"
        isOpen={open}
        onOpenChange={setOpen}
        closeLabel={A.close}
        {...(s === "loading"
          ? { loading: { label: "기록을 불러오는 중" } }
          : {})}
      >
        {s === "rejected" ? (
          <NotFoundBlock what="기록" />
        ) : s === "loading" ? null : (
          <Stack gap="card">
            <DetailList
              items={[
                {
                  label: "상태",
                  value:
                    s === "error" ? (
                      <StatusBadge tone="danger">
                        {A.proposal.status.failed}
                      </StatusBadge>
                    ) : s === "base" ? (
                      <StatusBadge tone="warning">
                        {A.proposal.status.approved}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="success">
                        {A.proposal.status.executed}
                      </StatusBadge>
                    ),
                },
                { label: "물은 사람", value: "관리자 A" },
                { label: "물은 시각", value: "2026-12-21 09:12" },
                { label: "모드", value: "모의 응답" },
              ]}
            />
            <Stack gap="item">
              <SectionHead title="단계" level={3} />
              {(s === "empty" ? steps.slice(0, 3) : steps).map((st) => (
                <Stack key={st.id} gap="tight">
                  <Row gap="tight" align="center">
                    <StatusIcon kind={st.tone} size={16} />
                    <strong>{st.title}</strong>
                    <span>{st.at}</span>
                  </Row>
                  {st.input || st.output ? (
                    <Disclosure title={st.summary}>
                      <Stack gap="item">
                        {st.input ? <DetailList items={st.input} /> : null}
                        {st.output ? (
                          <CodeBlock lang="json" copyLabel="출력 복사">
                            {st.output}
                          </CodeBlock>
                        ) : null}
                      </Stack>
                    </Disclosure>
                  ) : (
                    <Prose>
                      <p>{st.summary}</p>
                    </Prose>
                  )}
                  {st.kind === "execute" && s !== "empty" ? (
                    <DetailList
                      items={[
                        { label: "매체 요청 ID", value: REQUEST_ID },
                        { label: "일 예산", value: "300,000원 → 180,000원" },
                      ]}
                    />
                  ) : null}
                </Stack>
              ))}
              {s === "empty" ? (
                <EmptyState
                  variant="line"
                  title="기준을 넘은 캠페인이 없어 제안 · 결정 · 실행 단계가 없습니다"
                />
              ) : null}
            </Stack>
            {s === "base" ? (
              <ButtonGroup align="start">
                <Button variant="primary" onPress={noop}>
                  {A.result.recheck}
                </Button>
              </ButtonGroup>
            ) : s === "forbidden" ? (
              <Alert
                tone="info"
                title={A.proposal.viewer}
                description="결과 확인은 관리자만 누를 수 있습니다."
              />
            ) : null}
          </Stack>
        )}
      </Drawer>
    </>
  )
}
