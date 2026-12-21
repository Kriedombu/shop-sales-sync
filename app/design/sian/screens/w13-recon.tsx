"use client"

// W13 시안 — 입금 대조(SC-11 목록 · SC-11.1 한 건 서랍 · SC-11.2 처리 덩이 · 되돌리기 확인 · SC-11.3 이어 붙이기).
// 구조는 와이어프레임 W13(app/design/wire/recon/*), 모양은 시안 B · 팔레트 2(docs/시안-대장.md 「W13 · W14」).
// 지금 판에 없는 꼴은 근사: 표의 열 묶음 머리(정산서 │ 입금) → 열 이름으로 가름(정산서 예정일 · 지급액 │ 입금일 · 입금액 · 입금자 표기 — 디자인 시스템 요청 후보)
// 1280에서 차액 · 상태가 잘리지 않게 브랜드 · 정산 기간은 판매 곳 칸 둘째 줄로 묶음(와이어프레임은 따로 열)
// 서랍 안은 패널을 겹치지 않는다 — 절은 SectionHead + 테두리 묶음(DetailList boxed) · 단추 줄은 서랍 아래 고정(footer)
import { useState, type ReactNode } from "react"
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
  Field,
  FilterPick,
  ListPage,
  Pagination,
  Prose,
  Row,
  SearchField,
  SectionHead,
  Select,
  Stack,
  StatTiles,
  StatusIcon,
  StatusLine,
  Tabs,
  TextLink,
  Timeline,
  type Column,
} from "kriedombu-ui"
import type { ViewState } from "../states"
import {
  CASE,
  LINK_CANDIDATES,
  LINK_TXN,
  LONG_BRAND,
  LONG_SOURCE,
  RECON_ROWS,
  RECON_ROWS_20,
  RECON_STATUS,
  RECON_TABS,
  RECON_TOTAL_MANY,
  RESOLVED_ROW,
  signed,
  won,
  type ReconRow,
  type ReconStatus,
} from "../w13-data"
import {
  NotApplicable,
  NotFoundBlock,
  PeriodFilterBar,
  RetryBlock,
  noop,
} from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }

/** SC-11.2 처리 까닭 다섯(명세) */
const REASONS = [
  { value: "fee", label: "수수료 조정" },
  { value: "refund", label: "환불 차감" },
  { value: "hold", label: "보류금" },
  { value: "bank_fee", label: "은행 수수료" },
  { value: "other", label: "기타" },
]

const VIEWER = (
  <Alert
    tone="info"
    title="관리자만 할 수 있습니다"
    description="조회자로 보고 있습니다. 처리 · 되돌리기 · 이어 붙이기 · 떼기는 관리자에게 부탁하세요."
  />
)

/** 상태 — 아이콘 + 글(색에 기대지 않음 · 와이어프레임 판정 W13-7 1안) */
function StatusCell({ s }: { s: ReconStatus }) {
  const v = RECON_STATUS[s]
  return (
    <Row gap="tight" align="center">
      <StatusIcon kind={v.kind} size={16} />
      <span>{v.label}</span>
    </Row>
  )
}

const STATUS_FIT = (Object.keys(RECON_STATUS) as ReconStatus[]).map((k) => (
  <StatusCell key={k} s={k} />
))

const dash = (v: ReactNode) => (v === null || v === undefined ? "—" : v)

function ReconTable({
  rows,
  table,
  base,
  loading,
  long,
}: {
  rows: readonly ReconRow[]
  table: "card" | "flush"
  base: string
  loading?: boolean
  long?: boolean
}) {
  const cols: Column<ReconRow>[] = [
    {
      id: "payDate",
      label: "정산서 예정일",
      cell: (r) => dash(r.payDate),
      isNowrap: true,
    },
    {
      id: "source",
      label: "판매 곳 · 브랜드 · 정산 기간",
      cell: (r) => {
        const src = long && r.id === "c1" ? LONG_SOURCE : r.source
        const brand = long && r.id === "c1" ? LONG_BRAND : r.brand
        return (
          <Stack gap="tight">
            <TextLink href={`${base}/recon/case?case=${r.id}`} variant="cell">
              {brand === "—" ? src : `${src} · ${brand}`}
            </TextLink>
            <small>{r.period ?? "정산서 없음"}</small>
          </Stack>
        )
      },
      isRowHeader: true,
    },
    {
      id: "payout",
      label: "지급액",
      cell: (r) => (r.payout === null ? "—" : won(r.payout)),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "receivedOn",
      label: "입금일",
      cell: (r) => dash(r.receivedOn),
      isNowrap: true,
    },
    {
      id: "received",
      label: "입금액",
      cell: (r) => (r.received === null ? "—" : won(r.received)),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "counterparty",
      label: "입금자 표기",
      cell: (r) => dash(r.counterparty),
      isNowrap: true,
    },
    {
      id: "diff",
      label: "차액",
      cell: (r) => signed(r.diff),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "status",
      label: "상태",
      cell: (r) => <StatusCell s={r.status} />,
      fit: STATUS_FIT,
      isNowrap: true,
    },
  ]
  return (
    <DataTable
      label="대조 건"
      variant={table}
      columns={cols}
      rows={loading ? [] : rows}
      isLoading={loading}
      skeletonRows={7}
      narrow="list"
      empty={
        <EmptyState
          variant="line"
          title="이 기간에 안 맞는 건이 없습니다"
          description="맞음 · 기다림 탭에서 다른 건을 볼 수 있습니다."
        />
      }
      minWidth={920}
    />
  )
}

/** SC-11 입금 대조 목록 — 요약 띠 → 상태 탭 → 거르기 줄 → 한 표 */
export function ReconListSian(p: Props & { tab?: "mismatch" | "resolved" }) {
  const s = p.state
  const viewer = s === "forbidden"
  const empty = s === "empty"
  const rows =
    s === "many"
      ? RECON_ROWS_20
      : p.tab === "resolved"
        ? [RESOLVED_ROW]
        : RECON_ROWS
  const body = (key: string) =>
    s === "error" ? (
      <RetryBlock title="대조 건을 불러오지 못했습니다" />
    ) : (
      <Stack gap="card">
        <PeriodFilterBar
          label="대조 거르기"
          presets={[
            { value: "30", label: "지난 30일(11.23 - 12.22)" },
            { value: "month", label: "이번 달" },
            { value: "last", label: "지난달" },
            { value: "90", label: "지난 90일" },
          ]}
          defaultValue="30"
          range={{ from: "2026-11-23", to: "2026-12-22" }}
        >
          <FilterPick
            label="판매 곳"
            options={[
              { value: "p", label: "모의몰 P" },
              { value: "c", label: "모의몰 C" },
              { value: "o", label: "모의몰 O" },
              { value: "l", label: "모의몰 L" },
            ]}
          />
          <FilterPick
            label="브랜드"
            options={[
              { value: "a1", label: "브랜드 A1" },
              { value: "a2", label: "브랜드 A2" },
            ]}
          />
          <FilterPick
            label="안 맞는 꼴"
            options={(
              [
                "missing",
                "amount_diff",
                "duplicate",
                "ambiguous",
                "no_statement",
              ] as const
            ).map((k) => ({ value: k, label: RECON_STATUS[k].label }))}
          />
        </PeriodFilterBar>
        <ReconTable
          rows={
            empty
              ? []
              : key === "mismatch" || key === "resolved"
                ? rows
                : rows.slice(0, 3)
          }
          table={p.table}
          base={p.base}
          loading={s === "loading"}
          long={s === "long"}
        />
        {s === "many" ? (
          <Pagination
            page={1}
            size={20}
            total={RECON_TOTAL_MANY}
            hrefFor={(n) => `${p.base}/recon?state=many&page=${n}`}
            label="대조 건 쪽"
          />
        ) : null}
      </Stack>
    )
  const zero = empty
  return (
    <ListPage
      width="full"
      header={{
        title: "입금 대조",
        description: zero
          ? "아직 받은 은행 입금이 없습니다"
          : "마지막으로 받은 시각 — 은행 12.22 06:00 · 정산서 12.22 05:30",
      }}
      secondaryActions={[{ label: "CSV 내려받기", href: `${p.base}/recon` }]}
      notice={
        viewer ? (
          <Alert
            tone="info"
            title="조회자로 보고 있습니다"
            description="대조 건은 볼 수 있고, 처리 · 되돌리기 · 이어 붙이기는 관리자만 할 수 있습니다."
          />
        ) : s === "base" ? (
          <Alert
            tone="warning"
            title="정산서 O를 3일째 받지 못했습니다"
            description="모의몰 O 건이 「기다림」에 남아 있을 수 있습니다. 연결 상세에서 다시 받으세요."
          />
        ) : s === "success" ? (
          <NotApplicable
            state={s}
            reason="목록은 보기 · 거르기 · 내보내기만 합니다 — 처리 성공은 한 건 서랍에서 보입니다."
          />
        ) : s === "rejected" ? (
          <Alert
            tone="danger"
            title="기간은 90일까지 고를 수 있습니다"
            description="2026.08.01 - 2026.12.22(144일)을 골랐습니다. 지난 30일로 되돌렸습니다."
          />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "입금 대조를 불러오는 중" } }
        : {})}
    >
      {empty ? (
        <EmptyState
          title="아직 대조할 입금이 없습니다"
          description="통장을 연결하면 하루 두 번 입금을 받아 정산서와 맞춥니다."
          level={2}
          actions={
            <TextLink href={`${p.base}/connections/new/bank`}>
              통장 연결하기
            </TextLink>
          }
        />
      ) : (
        <>
          <StatTiles
            label="이 기간 요약"
            isLoading={s === "loading"}
            tiles={[
              {
                id: "payout",
                label: "정산서 지급액 합",
                value: s === "many" ? 1284530400 : 412880500,
                unit: "원",
                hint: s === "many" ? "512건" : "160건",
              },
              {
                id: "received",
                label: "맞은 입금 합",
                value: s === "many" ? 1271008100 : 404953300,
                unit: "원",
                hint: s === "many" ? "448건" : "140건",
              },
              {
                id: "open",
                label: "안 맞은 건수",
                value: s === "many" ? 64 : 12,
                unit: "건",
                hint: "기다림 5건은 따로",
              },
              {
                id: "diff",
                label: "차액 합",
                value: signed(s === "many" ? -13522300 : -7927200),
                tone: "danger",
                hint: "기간 안 모든 건",
              },
            ]}
          />
          <Tabs
            label="대조 상태"
            variant="underline"
            defaultSelectedKey={p.tab ?? "mismatch"}
            items={RECON_TABS.map(([id, label, n]) => ({
              id,
              label: `${label} ${s === "many" && id === "mismatch" ? RECON_TOTAL_MANY : n}`,
              content: body(id),
            }))}
          />
        </>
      )}
    </ListPage>
  )
}

/** 한 건 서랍 몸 — 정산서 → 이어진 입금 → 차이 → 후보 → 줄 견줌 → 수수료 견줌 → 건 기록 */
function CaseBody({
  base,
  s,
  resolved,
  children,
}: {
  base: string
  s: ViewState
  resolved?: boolean
  children?: ReactNode
}) {
  const missing = s === "empty"
  const many = s === "many"
  const deposits = missing
    ? []
    : many
      ? [
          ...CASE.deposits,
          {
            id: "t2",
            day: "2026.12.19",
            amount: 28000,
            counterparty: "P정산 4410",
            txn: "88120433",
            manual: true,
          },
          {
            id: "t3",
            day: "2026.12.22",
            amount: 28000,
            counterparty: "P몰 대금",
            txn: "88120871",
            manual: true,
          },
        ]
      : CASE.deposits
  const received = deposits.reduce((a, d) => a + d.amount, 0)
  const diff = received - CASE.payout
  const lines = many
    ? Array.from({ length: 12 }, (_, i) => ({
        ...(CASE.lines[i % 2] as (typeof CASE.lines)[number]),
        id: `o${i}`,
        order: `PO-202612${String(1 + i).padStart(2, "0")}-${100 + i}`,
      }))
    : CASE.lines
  return (
    <Stack gap="card">
      <Row gap="tight" align="center">
        <StatusCell
          s={resolved ? "resolved" : missing ? "missing" : "amount_diff"}
        />
        <span>지급액 {won(CASE.payout)}</span>
      </Row>
      {children}
      <Stack gap="item">
        <SectionHead title="정산서" level={3} />
        <DetailList
          variant="boxed"
          items={[
            { label: "판매액", value: won(CASE.sales) },
            { label: "수수료", value: signed(-CASE.fee) },
            { label: "공제", value: signed(-CASE.deduct) },
            { label: "지급액", value: <strong>{won(CASE.payout)}</strong> },
            { label: "지급 예정일", value: CASE.payDate },
            { label: "판", value: CASE.revision },
          ]}
        />
      </Stack>
      <Stack gap="item">
        <SectionHead title="이어진 입금" level={3} />
        <DataTable
          label="이어진 입금"
          variant="flush"
          narrow="list"
          listBelow={640}
          columns={[
            { id: "day", label: "입금일", cell: (d) => d.day, isNowrap: true },
            {
              id: "amount",
              label: "금액",
              cell: (d) => won(d.amount),
              isNumeric: true,
              isNowrap: true,
            },
            { id: "cp", label: "입금자 표기", cell: (d) => d.counterparty },
            { id: "txn", label: "거래 ID", cell: (d) => d.txn },
            ...(deposits.some((d) => d.manual)
              ? [
                  {
                    id: "act",
                    label: "동작",
                    srLabel: "떼기",
                    cell: (d: (typeof deposits)[number]) =>
                      d.manual && s !== "forbidden" ? (
                        <Button variant="ghost" onPress={noop}>
                          떼기
                        </Button>
                      ) : (
                        "—"
                      ),
                    isNowrap: true,
                  },
                ]
              : []),
          ]}
          rows={deposits}
          empty={<EmptyState variant="line" title="이어진 입금이 없습니다" />}
        />
      </Stack>
      <DetailList
        variant="boxed"
        items={[
          {
            label: "차이",
            value: <strong>{signed(diff)}</strong>,
            note: missing
              ? "지급 예정일(12.18)에서 3영업일이 지났습니다"
              : "지급 예정일보다 1영업일 늦게 들어왔습니다",
          },
        ]}
      />
      {resolved ? null : (
        <Stack gap="item">
          <SectionHead
            title="후보 입금"
            level={3}
            description="같은 곳 · 지난 30일 · 짝 없는 입금 — 금액 차 · 날짜 차가 작은 차례"
          />
          <DataTable
            label="후보 입금"
            variant="flush"
            narrow="list"
            listBelow={640}
            columns={[
              {
                id: "day",
                label: "입금일",
                cell: (d) => d.day,
                isNowrap: true,
              },
              {
                id: "amount",
                label: "금액",
                cell: (d) => won(d.amount),
                isNumeric: true,
                isNowrap: true,
              },
              { id: "cp", label: "입금자 표기", cell: (d) => d.counterparty },
              {
                id: "gap",
                label: "날짜 차",
                cell: (d) => d.dayGap,
                isNowrap: true,
              },
            ]}
            rows={CASE.candidates}
          />
          {s === "forbidden" ? null : (
            <span>
              <TextLink href={`${base}/recon/link`}>
                후보에서 골라 이어 붙이기
              </TextLink>
            </span>
          )}
        </Stack>
      )}
      <Stack gap="item">
        <SectionHead
          title={`정산서 줄 견줌 — 다른 줄 ${lines.length}개`}
          level={3}
        />
        <DataTable
          label="정산서 줄 견줌"
          variant="flush"
          narrow="list"
          listBelow={640}
          columns={[
            { id: "order", label: "주문 ID", cell: (l) => l.order },
            {
              id: "theirs",
              label: "정산서 금액",
              cell: (l) => won(l.theirs),
              isNumeric: true,
              isNowrap: true,
            },
            {
              id: "ours",
              label: "우리 금액",
              cell: (l) => won(l.ours),
              isNumeric: true,
              isNowrap: true,
            },
            {
              id: "gap",
              label: "차이",
              cell: (l) => signed(l.gap),
              isNumeric: true,
              isNowrap: true,
            },
          ]}
          rows={lines}
        />
      </Stack>
      <Stack gap="item">
        <SectionHead title="수수료 견줌" level={3} />
        <DetailList
          variant="boxed"
          items={[
            { label: "정산서 수수료", value: won(CASE.fee) },
            {
              label: `넣은 수수료율(${CASE.feeRate})로 셈`,
              value: won(CASE.feeCalc),
            },
            { label: "차이", value: signed(CASE.fee - CASE.feeCalc) },
          ]}
        />
      </Stack>
      <Stack gap="item">
        <SectionHead title="건 기록" level={3} />
        <Timeline
          label="건 기록"
          items={[
            ...CASE.events.map((e) => ({
              id: e.id,
              text: e.text,
              at: { dateTime: e.at, text: e.atText },
              who: e.who,
            })),
            ...(resolved
              ? [
                  {
                    id: "e4",
                    text: "처리함 — 수수료 조정 · 「12월 쿠폰 분담금 차감분(정산서 2판 반영)」",
                    at: {
                      dateTime: "2026-12-22T09:40:00+09:00",
                      text: "12.22 09:40",
                    },
                    who: "관리자 A",
                  },
                ]
              : []),
          ]}
        />
      </Stack>
    </Stack>
  )
}

/** 서랍 아래 고정 단추 줄 — 상태마다 주 단추 하나 */
function CaseFooter({
  s,
  resolved,
  onResolve,
}: {
  s: ViewState
  resolved?: boolean
  onResolve?: () => void
}) {
  if (s === "forbidden") return VIEWER
  return (
    <ButtonGroup align="end">
      {resolved ? (
        <Button variant="primary" onPress={noop}>
          되돌리기
        </Button>
      ) : (
        <>
          <Button variant="outline" onPress={noop}>
            이어 붙이기
          </Button>
          <Button variant="primary" onPress={onResolve ?? noop}>
            처리
          </Button>
        </>
      )}
    </ButtonGroup>
  )
}

function CaseDrawer({
  title,
  s,
  footer,
  children,
}: {
  title: string
  s: ViewState
  footer?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(true)
  return (
    <Drawer
      title={title}
      placement="right"
      size="panel"
      isOpen={open}
      onOpenChange={setOpen}
      closeLabel="닫기"
      footer={footer}
      {...(s === "loading"
        ? { loading: { label: "대조 건을 불러오는 중" } }
        : {})}
    >
      {children}
    </Drawer>
  )
}

const caseTitle = (s: ViewState) =>
  s === "long" ? `${LONG_SOURCE} · ${LONG_BRAND} · 12.01 - 12.15` : CASE.title

/** SC-11.1 대조 한 건 — 목록 위 오른쪽 서랍 */
export function CaseSian(p: Props) {
  const s = p.state
  const resolved = s === "success"
  return (
    <>
      <ReconListSian
        {...p}
        state={s === "forbidden" || s === "many" || s === "long" ? s : "base"}
        {...(resolved ? { tab: "resolved" as const } : {})}
      />
      <CaseDrawer
        title={caseTitle(s)}
        s={s}
        footer={
          s === "rejected" || s === "error" || s === "loading" ? undefined : (
            <CaseFooter s={s} resolved={resolved} />
          )
        }
      >
        {s === "rejected" ? (
          <NotFoundBlock what="대조 건" />
        ) : s === "error" ? (
          <RetryBlock title="대조 건을 불러오지 못했습니다" />
        ) : s === "loading" ? null : (
          <CaseBody base={p.base} s={s} resolved={resolved}>
            {resolved ? (
              <Alert
                tone="success"
                title="처리했습니다"
                description="이 건은 「처리함」 탭으로 옮겼습니다. 되돌리면 다시 「안 맞음」으로 돌아갑니다."
              />
            ) : null}
          </CaseBody>
        )}
      </CaseDrawer>
    </>
  )
}

/** SC-11.2 처리 덩이 — 서랍 안 제자리(와이어프레임 판정 W13-13 1안) */
export function ResolveSian(p: Props) {
  const s = p.state
  if (s === "forbidden" || s === "empty" || s === "many")
    return (
      <>
        <CaseSian {...p} />
        <Stack gap="card">
          <NotApplicable
            state={s}
            reason={
              s === "forbidden"
                ? "조회자는 「처리」 단추가 없어 이 덩이를 열 수 없습니다(한 건 서랍 시안의 「권한 없음」)."
                : "처리 덩이는 건 하나만 다룹니다. 아래는 한 건 서랍입니다."
            }
          />
        </Stack>
      </>
    )
  const resolved = s === "success"
  const long = s === "long"
  return (
    <>
      <ReconListSian {...p} state="base" />
      <CaseDrawer
        title={caseTitle(s === "long" ? "base" : s)}
        s="base"
        footer={resolved ? <CaseFooter s={s} resolved /> : undefined}
      >
        <CaseBody base={p.base} s="base" resolved={resolved}>
          {resolved ? (
            <Alert
              tone="success"
              title="처리했습니다"
              description="이 건은 「처리함」 탭으로 옮겼습니다. 되돌리면 다시 「안 맞음」으로 돌아갑니다."
            />
          ) : (
            <Stack gap="item">
              <Divider />
              <SectionHead title="안 맞는 건 처리" level={3} />
              <DetailList
                variant="boxed"
                items={[
                  { label: "대상 지급액", value: won(CASE.payout) },
                  { label: "차액", value: <strong>{signed(-56000)}</strong> },
                ]}
              />
              {s === "error" ? (
                <Alert
                  tone="danger"
                  title="처리하지 못했습니다"
                  description="잠시 뒤 다시 시도하세요. 고른 까닭 · 메모는 그대로 있습니다."
                />
              ) : null}
              <Select
                label="까닭"
                isRequired
                options={REASONS}
                defaultValue={s === "rejected" ? null : "fee"}
                {...(s === "rejected"
                  ? { errorMessage: "까닭을 고르세요" }
                  : {})}
              />
              <Field
                label="메모"
                isRequired
                showCount
                maxLength={200}
                defaultValue={
                  s === "rejected"
                    ? ""
                    : long
                      ? "12월 쿠폰 분담금 차감분 — 정산서 2판에서 수수료 항목으로 옮겨졌고, 모의몰 P 판매자 센터 공지(12.17)와 담당자 메일로 금액을 확인했습니다. 다음 달 정산서에서 같은 항목이 다시 나오면 이 메모를 근거로 같은 까닭으로 처리합니다."
                      : "12월 쿠폰 분담금 차감분(정산서 2판 반영)"
                }
                {...(s === "rejected"
                  ? { errorMessage: "메모를 1 – 200자로 적으세요" }
                  : {})}
              />
              <ButtonGroup align="end">
                <Button variant="outline" onPress={noop}>
                  취소
                </Button>
                <Button
                  variant="primary"
                  onPress={noop}
                  isPending={s === "loading"}
                >
                  처리함
                </Button>
              </ButtonGroup>
              <Divider />
            </Stack>
          )}
        </CaseBody>
      </CaseDrawer>
    </>
  )
}

/** SC-11.2 되돌리기 확인 — 처리함 건 서랍의 「되돌리기」 → 가운데 확인 창 */
export function UndoSian(p: Props) {
  const s = p.state
  if (s === "success" || s === "forbidden" || s === "empty" || s === "many")
    return (
      <>
        <Stack gap="card">
          <NotApplicable
            state={s}
            reason={
              s === "success"
                ? "되돌리면 창이 닫히고 건은 「안 맞음」 탭으로 돌아갑니다(건 기록에 「되돌림」 한 줄)."
                : s === "forbidden"
                  ? "조회자는 「되돌리기」 단추가 없어 이 창을 열 수 없습니다."
                  : "확인 창은 건 하나만 다룹니다."
            }
          />
        </Stack>
        <ReconListSian {...p} state={s === "forbidden" ? s : "base"} />
      </>
    )
  return (
    <>
      <ReconListSian {...p} state="base" tab="resolved" />
      <ConfirmDialog
        defaultOpen
        title="처리를 되돌릴까요?"
        icon={null}
        tone="primary"
        action="되돌리기"
        pendingLabel="되돌리는 중"
        cancel="취소"
        isPending={s === "loading"}
        error={
          s === "error"
            ? {
                title: "되돌리지 못했습니다",
                detail: "잠시 뒤 다시 시도하세요.",
              }
            : s === "rejected"
              ? {
                  title: "이미 되돌린 건입니다",
                  detail:
                    "다른 관리자가 먼저 되돌렸습니다. 창을 닫으면 건을 새로 읽습니다.",
                }
              : null
        }
        notes={["다시 「안 맞음」 탭으로 돌아갑니다. 처리 기록은 남습니다."]}
        onConfirm={noop}
      >
        <DetailList
          variant="boxed"
          items={[
            {
              label: "건",
              value: s === "long" ? caseTitle("long") : CASE.title,
            },
            { label: "차액", value: signed(-56000) },
            { label: "처리한 까닭", value: "수수료 조정" },
            { label: "처리한 사람", value: "관리자 A · 12.22 09:40" },
          ]}
        />
      </ConfirmDialog>
    </>
  )
}

/** SC-11.3 이어 붙이기 — 한 건 서랍 안 단계(와이어프레임 판정 W13-16 1안) */
export function LinkSian(p: Props) {
  const s = p.state
  const [picked, setPicked] = useState<string[]>(
    s === "rejected" ? ["s1"] : ["s1", "s2"],
  )
  const [open, setOpen] = useState(true)
  if (s === "forbidden")
    return (
      <>
        <CaseSian {...p} />
        <Stack gap="card">
          <NotApplicable
            state={s}
            reason="조회자는 「이어 붙이기」 단추가 없어 이 단계를 열 수 없습니다(한 건 서랍 시안의 「권한 없음」)."
          />
        </Stack>
      </>
    )
  const rows =
    s === "empty"
      ? []
      : s === "many"
        ? Array.from({ length: 12 }, (_, i) => ({
            ...(LINK_CANDIDATES[
              i % LINK_CANDIDATES.length
            ] as (typeof LINK_CANDIDATES)[number]),
            id: `s${i + 1}`,
          }))
        : LINK_CANDIDATES
  const sum = rows
    .filter((r) => picked.includes(r.id))
    .reduce((a, r) => a + r.payout, 0)
  const left = LINK_TXN.amount - sum
  const ok = left === 0
  return (
    <>
      <ReconListSian {...p} state="base" />
      <Drawer
        title="이어 붙이기"
        placement="right"
        size="panel"
        isOpen={open}
        onOpenChange={setOpen}
        closeLabel="닫기"
        {...(s === "loading"
          ? { loading: { label: "후보를 불러오는 중" } }
          : {})}
        footer={
          s === "loading" ? undefined : (
            <Stack gap="tight">
              <StatusLine tone={ok ? "success" : "warning"}>
                {ok
                  ? "금액이 맞습니다"
                  : "남는 차액이 0이 되어야 이어 붙일 수 있습니다"}
              </StatusLine>
              <ButtonGroup align="end">
                <Button variant="outline" onPress={noop}>
                  취소
                </Button>
                <Button variant="primary" onPress={noop} isDisabled={!ok}>
                  이어 붙이기
                </Button>
              </ButtonGroup>
            </Stack>
          )
        }
      >
        {s === "loading" ? null : (
          <Stack gap="card">
            <TextLink href={`${p.base}/recon/case`} variant="sub">
              ← 한 건으로 돌아가기
            </TextLink>
            {s === "success" ? (
              <NotApplicable
                state={s}
                reason="이어 붙이면 이 단계가 닫히고 한 건 서랍의 「이어진 입금」에 새 줄이 보입니다."
              />
            ) : null}
            {s === "error" ? (
              <Alert
                tone="danger"
                title="이어 붙이지 못했습니다"
                description="그사이 고른 정산서가 다른 입금과 이어졌습니다. 후보를 새로 읽었습니다."
              />
            ) : null}
            <DetailList
              variant="boxed"
              items={[
                {
                  label: "맞출 입금",
                  value: `${LINK_TXN.day} · ${won(LINK_TXN.amount)}`,
                },
                {
                  label: "입금자 표기",
                  value:
                    s === "long"
                      ? `${LINK_TXN.counterparty} 겨울 시즌 협업 라인 해외 직구 전용관 묶음 지급`
                      : LINK_TXN.counterparty,
                },
              ]}
            />
            <Stack gap="item">
              <SearchField
                label="후보 찾기"
                placeholder="정산 기간 · 브랜드 · 금액"
              />
              <Prose>
                <p>
                  <small>
                    같은 곳(모의몰 O) · 지난 30일 · 짝 없는 정산서 — 금액 차 ·
                    날짜 차가 작은 차례
                  </small>
                </p>
              </Prose>
            </Stack>
            <DataTable
              label="후보 정산서"
              variant="flush"
              narrow="list"
              listBelow={640}
              selectionMode="multiple"
              selectedKeys={picked}
              onSelectionChange={setPicked}
              rowName={(r) => `${r.payDate} ${r.brand} ${won(r.payout)}`}
              columns={[
                {
                  id: "payDate",
                  label: "지급 예정일",
                  cell: (r) => r.payDate,
                  isNowrap: true,
                },
                { id: "brand", label: "브랜드", cell: (r) => r.brand },
                {
                  id: "period",
                  label: "정산 기간",
                  cell: (r) => r.period,
                  isNowrap: true,
                },
                {
                  id: "payout",
                  label: "지급액",
                  cell: (r) => won(r.payout),
                  isNumeric: true,
                  isNowrap: true,
                },
              ]}
              rows={rows}
              empty={
                <EmptyState
                  variant="line"
                  title="짝 없는 정산서가 없습니다"
                  description="지난 30일 안 모의몰 O의 정산서가 모두 짝을 찾았습니다. 검색으로 기간 밖을 찾으세요."
                />
              }
            />
            <DetailList
              variant="boxed"
              items={[
                { label: "입금 금액", value: won(LINK_TXN.amount) },
                {
                  label: `고른 합계(${picked.length}건)`,
                  value: won(sum),
                },
                {
                  label: "남는 차액",
                  value: <strong>{signed(left)}</strong>,
                  ...(ok
                    ? {}
                    : {
                        action: (
                          <TextLink
                            href={`${p.base}/recon/resolve`}
                            variant="sub"
                          >
                            + 차이 처리
                          </TextLink>
                        ),
                      }),
                },
              ]}
            />
          </Stack>
        )}
      </Drawer>
    </>
  )
}
