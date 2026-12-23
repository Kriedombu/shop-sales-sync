"use client"

// SC-7 비용 · 목표(docs/spec/screens.md SC-7 · W7 시안 app/design/sian/screens/costs.tsx — 판정 D-022 · D-023)
// 제목 줄 → (조회자 문구 · 저장 결과) → 손익분기 → 밑줄 탭 넷(판매 수수료 · 원가 · 배송비 · 목표)
// 비용 탭: 검색 + 엑셀 · CSV로 넣기 → 그 자리에서 고치는 표 → 바뀐 내역(20줄씩) → 아래 고정 저장 띠(바꾼 곳이 있을 때 · 저장 하나 = 한 트랜잭션)
// 목표 탭: 넣은 목표 표(진도 막대) → 목표 넣기 양식(한 브랜드 · 달의 세 지표 한 트랜잭션)
// 상태 견본: /layout-preview/settings/costs?state=
import { useMemo, useRef, useState, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  AmountInput,
  Button,
  ButtonGroup,
  DataTable,
  EditableTable,
  EmptyState,
  FileButton,
  Field,
  Menu,
  FilterBar,
  FormSection,
  FormFrame,
  Meter,
  OverviewPage,
  Pagination,
  SearchField,
  Select,
  Skeleton,
  Stack,
  StickyBar,
  Tabs,
  Truncate,
  useWidth,
  type Column,
  type EditableRow,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { downloadChecked } from "../../export-actions"
import {
  HISTORY_PAGE,
  type CostKind,
  type FieldError,
} from "@/lib/settings/rules"
import type { SheetError } from "@/lib/settings/sheet"
import type {
  CostChangeView,
  CostKindView,
  CostsViewData,
  CostTab,
  TargetLineView,
} from "@/lib/settings/view"
import { importCosts, setCosts, setTargets } from "@/app/(app)/client-actions"
import { Retry, Section, ViewerNotice } from "../parts"

const C = COPY.screens.costs
const NONE = COPY.screens.settings.none
const KINDS: CostKind[] = ["fee_rate", "cogs_rate", "shipping_won"]

const won = (v: string | number) =>
  `${Number(v).toLocaleString("ko-KR")}${COPY.unit.won}`
/** 비용 값 글 — 수수료율 · 원가율 「10.5%」 · 배송비 「3,000원」 */
const costText = (kind: CostKind, v: string) =>
  kind === "shipping_won" ? won(v) : `${v}%`

/** 액션 결과의 칸 까닭(거절일 때만 붙음 — 감싸개 타입에는 없다) */
const errorsOf = (r: object): FieldError[] =>
  (r as { errors?: FieldError[] }).errors ?? []

type Notice = {
  tone: "success" | "danger"
  title: string
  description?: string
}

/** 비용 칸 까닭 → 글 */
function whyOf(kind: CostKind, e: FieldError) {
  if (e.field === "target")
    return (
      C.why.target[e.code as "unknown" | "duplicate" | "required"] ??
      C.why.target.unknown
    )
  if (e.field === "value")
    return e.code === "format"
      ? C.why.value.format
      : kind === "shipping_won"
        ? C.why.value.won
        : C.why.value.rate
  return C.why.effectiveFrom
}

// ── 비용 탭 ──

/** 고치는 표 열 — 표 최소 폭(열 최소 폭 + 칸 여백 16의 합)보다 칸이 좁으면 양식으로 쌓는다 */
const COLUMNS = (k: (typeof C.kinds)[CostKind]) =>
  [
    { id: "target", label: k.target, kind: "read", minWidth: 200 },
    { id: "now", label: C.cols.now, kind: "read", minWidth: 96 },
    { id: "from", label: C.cols.from, kind: "text", minWidth: 132 },
    { id: "value", label: C.cols.value(k.unit), kind: "number", minWidth: 120 },
  ] as const
const TABLE_MIN = COLUMNS(C.kinds.fee_rate).reduce(
  (a, c) => a + c.minWidth + 16,
  0,
)

type Cells = Record<string, { from: string; value: string }>

function CostTabView({
  kind,
  data,
  today,
  page,
  viewer,
  onNotice,
  path,
  seed,
}: {
  kind: CostKind
  data: CostKindView
  today: string
  page: number
  viewer: boolean
  onNotice: (n: Notice | null) => void
  path: string
  seed?: Seed
}) {
  const k = C.kinds[kind]
  const router = useRouter()
  const initial = useMemo(
    (): Cells =>
      Object.fromEntries(
        data.lines.map((l) => [l.target, { from: today, value: l.now ?? "" }]),
      ),
    [data.lines, today],
  )
  // 견본(seed)의 거절: 첫 줄에 틀린 새 값(105%)을 넣고 저장한 뒤
  const first = data.lines[0]?.target
  const [cells, setCells] = useState<Cells>(() =>
    seed === "rejected" && first
      ? { ...initial, [first]: { from: today, value: "105" } }
      : initial,
  )
  const [errors, setErrors] = useState<Record<string, FieldError[]>>(() =>
    seed === "rejected" && first
      ? { [first]: [{ row: 0, field: "value", code: "range" }] }
      : {},
  )
  const [failed, setFailed] = useState(seed === "rejected")
  // 새로 고침으로 지금 값이 바뀌면 입력칸만 새 값으로 맞춘다(react.dev 「Adjusting some state
  // when a prop changes」). key로 통째로 다시 붙이면 진행 중인 넣기의 안내 · 검색어까지 사라진다
  const sig = JSON.stringify(data.lines)
  const [prevSig, setPrevSig] = useState(sig)
  if (sig !== prevSig) {
    setPrevSig(sig)
    setCells(initial)
    setErrors({})
    setFailed(false)
  }
  const [q, setQ] = useState("")
  const [saving, startSave] = useTransition()
  const [importing, startImport] = useTransition()
  const [sheet, setSheet] = useState<ReactNode>(null)
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const narrow = width > 0 && width < TABLE_MIN

  const changed = data.lines.filter((l) => {
    const c = cells[l.target]
    return c && c.value.trim() !== "" && Number(c.value) !== Number(l.now)
  })
  const shown = data.lines.filter((l) =>
    l.name.toLowerCase().includes(q.trim().toLowerCase()),
  )

  const rows: EditableRow[] = shown.map((l) => {
    const c = cells[l.target] ?? { from: today, value: "" }
    const errs = errors[l.target] ?? []
    const at = (field: string) => {
      const e = errs.find((x) => x.field === field)
      return e ? { status: "danger" as const, message: whyOf(kind, e) } : {}
    }
    return {
      id: l.target,
      name: l.name,
      cells: {
        target: { value: l.name, isReadOnly: true },
        now: {
          value: l.now === null ? NONE : costText(kind, l.now),
          isReadOnly: true,
        },
        from: { value: c.from, ...at("effectiveFrom") },
        value: { value: c.value, ...at("value") },
      },
    }
  })

  function save() {
    onNotice(null)
    startSave(async () => {
      const r = await setCosts({
        kind,
        via: "table",
        rows: changed.map((l) => ({
          target: l.target,
          value: Number(cells[l.target].value),
          effectiveFrom: cells[l.target].from,
        })),
      })
      if (r.ok) {
        const froms = [
          ...new Set(changed.map((l) => cells[l.target].from)),
        ].sort()
        setErrors({})
        setFailed(false)
        onNotice({
          tone: "success",
          title:
            changed.length === 1
              ? C.saved(froms[0])
              : C.savedMany(changed.length, froms[0]),
          description: C.savedNote,
        })
        router.refresh()
        return
      }
      const by: Record<string, FieldError[]> = {}
      for (const e of errorsOf(r)) {
        const l = e.row === undefined ? undefined : changed[e.row]
        if (l) (by[l.target] ??= []).push(e)
      }
      setErrors(by)
      setFailed(true)
    })
  }

  function upload(files: File[]) {
    const file = files[0]
    if (!file) return
    setSheet(null)
    onNotice(null)
    startImport(async () => {
      const fd = new FormData()
      fd.set("kind", kind)
      fd.set("file", file)
      const r = await importCosts(fd)
      if (r.ok) {
        onNotice({
          tone: "success",
          title: C.file.done(r.data.count),
          description: C.savedNote,
        })
        router.refresh()
        return
      }
      const x = r as typeof r & {
        sheet?: SheetError
        errors?: FieldError[]
        lines?: number[]
      }
      const lines = (x.errors ?? []).map((e) =>
        C.file.line(
          e.row !== undefined && x.lines ? x.lines[e.row] : 0,
          whyOf(kind, e),
        ),
      )
      setSheet(
        <Alert
          tone="danger"
          title={C.file.failed}
          description={
            x.sheet ? (
              C.file.sheet[x.sheet]
            ) : (
              <Stack gap="item">
                {lines.slice(0, 10).map((t, i) => (
                  <span key={i}>{t}</span>
                ))}
                {lines.length > 10 ? (
                  <span>{C.file.more(lines.length - 10)}</span>
                ) : null}
              </Stack>
            )
          }
        />,
      )
    })
  }

  const many = data.history.total > HISTORY_PAGE
  const histCols: Column<CostChangeView>[] = [
    {
      id: "from",
      label: C.history.cols.from,
      cell: (r) => r.from,
      isNowrap: true,
    },
    {
      id: "target",
      label: C.history.cols.target,
      cell: (r) => <Truncate maxWidth="18rem">{r.target}</Truncate>,
      isRowHeader: true,
    },
    {
      id: "value",
      label: C.history.cols.value,
      cell: (r) =>
        r.prev === null
          ? costText(kind, r.value)
          : `${costText(kind, r.prev)} → ${costText(kind, r.value)}`,
      isNowrap: true,
    },
    { id: "by", label: C.history.cols.by, cell: (r) => r.by },
    { id: "at", label: C.history.cols.at, cell: (r) => r.at, isNowrap: true },
  ]

  return (
    <Stack gap="section">
      {data.history.total === 0 ? (
        <Alert
          tone="info"
          title={C.empty}
          description={C.emptyHelp(k.target)}
        />
      ) : null}
      <FilterBar label={C.filterLabel(k.tab)}>
        <SearchField
          label={k.target}
          placeholder={C.searchPlaceholder(k.target)}
          value={q}
          onSearch={(v) => setQ(v)}
        />
      </FilterBar>
      <Section
        title={k.title}
        description={`${C.tableDescription} ${C.file.help}`}
        action={
          <ButtonGroup>
            {/* 내보내기 — 넣기와 같은 꼴(머리 「대상 · 값 · 적용 시작일」 · 모든 줄). 조회자도 함(REQ-47) */}
            <Menu
              label={C.file.exportLabel(k.tab)}
              trigger={<Button variant="secondary">{C.file.export}</Button>}
              sections={[
                {
                  id: "format",
                  items: [
                    { id: "csv", label: C.file.exportItem("CSV") },
                    { id: "xlsx", label: C.file.exportItem(COPY.unit.xlsx) },
                  ],
                },
              ]}
              onAction={(format) =>
                void downloadChecked(
                  `/api/export/costs?kind=${kind}&format=${format}`,
                ).then((ok) =>
                  setSheet(
                    ok ? null : (
                      <Alert
                        tone="danger"
                        title={COPY.screens.sales.export.failed}
                        description={COPY.screens.sales.export.failedHelp}
                      />
                    ),
                  ),
                )
              }
            />
            <FileButton
              aria-label={C.file.label(k.tab)}
              buttonLabel={C.file.button}
              variant="secondary"
              accept=".csv,.xlsx"
              acceptLabel={C.file.acceptLabel}
              maxSize={900_000}
              isDisabled={viewer}
              isPending={importing}
              pendingText={C.file.pending}
              onFilesChange={upload}
            />
          </ButtonGroup>
        }
      >
        {sheet}
        <div ref={box}>
          {narrow ? (
            // 좁은 폭(표 최소 폭보다 좁음): 대상마다 작은 양식으로 쌓음(W7 시안 판정 D-023)
            shown.length === 0 ? (
              <EmptyState variant="line" title={C.noMatch} />
            ) : (
              <Stack gap="section">
                {shown.map((l) => {
                  const c = cells[l.target] ?? { from: today, value: "" }
                  const e = (field: string) => {
                    const x = (errors[l.target] ?? []).find(
                      (y) => y.field === field,
                    )
                    return x
                      ? { isInvalid: true, errorMessage: whyOf(kind, x) }
                      : {}
                  }
                  const set = (col: "from" | "value") => (v: string) =>
                    setCells((s) => ({
                      ...s,
                      [l.target]: { ...s[l.target], [col]: v },
                    }))
                  return (
                    <FormSection
                      key={l.target}
                      title={<Truncate maxWidth="100%">{l.name}</Truncate>}
                      description={`${C.cols.now} ${l.now === null ? NONE : costText(kind, l.now)}`}
                      headingLevel={3}
                    >
                      <Field
                        label={C.cols.from}
                        value={c.from}
                        onChange={set("from")}
                        isDisabled={viewer}
                        width="half"
                        {...e("effectiveFrom")}
                      />
                      <Field
                        label={C.cols.value(k.unit)}
                        inputMode="decimal"
                        value={c.value}
                        onChange={set("value")}
                        isDisabled={viewer}
                        width="half"
                        {...e("value")}
                      />
                    </FormSection>
                  )
                })}
              </Stack>
            )
          ) : (
            <EditableTable
              label={k.title}
              columns={COLUMNS(k)}
              rows={rows}
              isReadOnly={viewer}
              empty={<EmptyState variant="line" title={C.noMatch} />}
              onChange={(row, col, v) =>
                setCells((s) => ({ ...s, [row]: { ...s[row], [col]: v } }))
              }
            />
          )}
        </div>
      </Section>
      <Section
        title={C.history.title}
        description={
          many
            ? C.history.descriptionMany(data.history.total)
            : C.history.description
        }
      >
        {data.history.total === 0 ? (
          <EmptyState variant="line" title={C.history.empty} />
        ) : (
          <>
            <DataTable
              label={C.history.title}
              variant="flush"
              columns={histCols}
              rows={data.history.rows}
              minWidth={640}
            />
            {many ? (
              <Pagination
                page={page}
                size={HISTORY_PAGE}
                total={data.history.total}
                label={C.history.pages}
                hrefFor={(p) => `${path}?tab=${kind}&page=${p}`}
              />
            ) : null}
          </>
        )}
      </Section>
      {changed.length > 0 && !viewer ? (
        <StickyBar
          position="sticky"
          changed={changed.length}
          notice={
            failed ? (
              <Alert
                tone="danger"
                title={C.saveFailed}
                description={C.saveFailedHelp}
              />
            ) : undefined
          }
        >
          <Button
            variant="secondary"
            isDisabled={saving}
            onPress={() => {
              setCells(initial)
              setErrors({})
              setFailed(false)
            }}
          >
            {C.revert}
          </Button>
          <Button onPress={save} isPending={saving}>
            {C.save}
          </Button>
        </StickyBar>
      ) : null}
    </Stack>
  )
}

// ── 목표 탭 ──

type TargetForm = {
  brand: string
  month: string
  sales: number | null
  ad: number | null
  roas: number | null
}

function TargetsTabView({
  data,
  rows,
  viewer,
  seed,
}: {
  data: CostsViewData
  rows: TargetLineView[] | null
  viewer: boolean
  seed?: Seed
}) {
  const T = C.targets
  const router = useRouter()
  const thisMonth = data.today.slice(0, 7)
  const fill = (brand: string, month: string): TargetForm => {
    const r = rows?.find((x) => x.brand === brand && x.month === month)
    return {
      brand,
      month,
      sales: r?.sales ? Number(r.sales) : null,
      ad: r?.ad ? Number(r.ad) : null,
      roas: r?.roas ? Number(r.roas) : null,
    }
  }
  const [form, setForm] = useState<TargetForm>(() =>
    fill(data.brands[0]?.id ?? "", thisMonth),
  )
  const [errors, setErrors] = useState<FieldError[]>(() =>
    seed === "rejected" ? [{ field: "sales", code: "range" }] : [],
  )
  const [notice, setNotice] = useState<ReactNode>(() =>
    seed === "rejected" ? (
      <Alert tone="danger" title={T.failed} description={COPY.error.invalid} />
    ) : seed === "success" ? (
      <Alert tone="success" title={T.saved(thisMonth)} />
    ) : null,
  )
  // 새로 고침으로 목표가 바뀌면 고른 브랜드 · 월의 입력칸만 새 값으로 — 저장 안내는 남긴다
  const sig = JSON.stringify(rows)
  const [prevSig, setPrevSig] = useState(sig)
  if (sig !== prevSig) {
    setPrevSig(sig)
    setForm(fill(form.brand, form.month))
  }
  const [saving, startSave] = useTransition()
  const err = (field: string, why: string) =>
    errors.some((e) => e.field === field)
      ? { isInvalid: true, errorMessage: why }
      : {}
  const line = rows?.find(
    (x) => x.brand === form.brand && x.month === form.month,
  )
  const brandName =
    data.brands.find((b) => b.id === form.brand)?.name ?? form.brand

  const cols: Column<TargetLineView>[] = [
    { id: "month", label: T.cols.month, cell: (r) => r.month, isNowrap: true },
    {
      id: "brand",
      label: T.cols.brand,
      cell: (r) => <Truncate maxWidth="18rem">{r.brandName}</Truncate>,
      isRowHeader: true,
    },
    {
      id: "sales",
      label: T.cols.sales,
      cell: (r) => (r.sales ? won(r.sales) : NONE),
      isNumeric: true,
    },
    {
      id: "ad",
      label: T.cols.ad,
      cell: (r) => (r.ad ? won(r.ad) : NONE),
      isNumeric: true,
    },
    {
      id: "roas",
      label: T.cols.roas,
      cell: (r) => (r.roas ? Number(r.roas).toFixed(2) : NONE),
      isNumeric: true,
    },
    {
      id: "actual",
      label: T.cols.actual,
      cell: (r) => (r.actual === null ? NONE : won(r.actual)),
      isNumeric: true,
    },
    {
      id: "progress",
      label: T.cols.progress,
      cell: (r) =>
        !r.started ? (
          T.notStarted
        ) : r.progress === null ? (
          NONE
        ) : (
          <Meter
            label={T.progressLabel(r.month, r.brandName)}
            hideLabel
            value={Math.min(r.progress, 100)}
            valueLabel={`${r.progress}%`}
          />
        ),
      width: "10rem",
    },
  ]

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setNotice(null)
    startSave(async () => {
      const r = await setTargets({
        brand: form.brand,
        month: form.month,
        values: { sales: form.sales, ad_cost: form.ad, roas: form.roas },
      })
      if (r.ok) {
        setErrors([])
        setNotice(
          <Alert tone="success" title={T.saved(form.month)} live="status" />,
        )
        router.refresh()
        return
      }
      setErrors(errorsOf(r))
      setNotice(
        <Alert tone="danger" title={T.failed} description={r.message} />,
      )
    })
  }

  return (
    <Stack gap="section">
      <Section title={T.title} description={T.description}>
        {rows === null ? (
          <Retry title={T.error} />
        ) : rows.length === 0 ? (
          <Alert tone="info" title={T.empty} description={T.emptyHelp} />
        ) : (
          <DataTable
            label={T.title}
            variant="flush"
            columns={cols}
            rows={rows}
            minWidth={880}
          />
        )}
      </Section>
      <Section title={T.formTitle} description={T.formDescription}>
        <FormFrame
          onSubmit={submit}
          notice={notice ?? undefined}
          actions={
            <ButtonGroup align="end">
              <Button type="submit" isDisabled={viewer} isPending={saving}>
                {T.submit}
              </Button>
            </ButtonGroup>
          }
        >
          <Select
            label={T.brand}
            options={data.brands.map((b) => ({ value: b.id, label: b.name }))}
            value={form.brand}
            onChange={(v) => v && setForm(fill(v, form.month))}
            width="half"
            isDisabled={viewer}
          />
          <Select
            label={T.month}
            options={data.months.map((m) => ({ value: m, label: m }))}
            value={form.month}
            onChange={(v) => v && setForm(fill(form.brand, v))}
            width="half"
            isDisabled={viewer}
          />
          <AmountInput
            label={T.sales}
            unit={COPY.unit.won}
            value={form.sales}
            onChange={(v) => setForm((f) => ({ ...f, sales: v }))}
            width="half"
            isDisabled={viewer}
            {...err("sales", T.why.won)}
          />
          <AmountInput
            label={T.ad}
            unit={COPY.unit.won}
            value={form.ad}
            onChange={(v) => setForm((f) => ({ ...f, ad: v }))}
            width="half"
            isDisabled={viewer}
            {...err("ad_cost", T.why.won)}
          />
          <AmountInput
            label={T.roas}
            description={T.roasHelp}
            maxFractionDigits={2}
            value={form.roas}
            onChange={(v) => setForm((f) => ({ ...f, roas: v }))}
            width="quarter"
            isDisabled={viewer}
            {...err("roas", T.why.roas)}
          />
          {line && line.started && line.progress !== null ? (
            <Meter
              label={T.progressForm(form.month)}
              value={Math.min(line.progress, 100)}
              valueLabel={`${line.progress}% · ${brandName} ${line.actual === null ? NONE : won(line.actual)}`}
            />
          ) : (
            <Meter
              label={T.progressForm(form.month)}
              value={0}
              valueLabel={
                `${form.month}-01` > data.today
                  ? T.progressFuture
                  : T.progressNone
              }
            />
          )}
        </FormFrame>
      </Section>
    </Stack>
  )
}

// ── 화면 ──

/** 견본(상태 견본 /layout-preview)만 — 거절 · 성공을 처음부터 그린다 */
export type Seed = "rejected" | "success"

export function CostsView({
  data,
  path = "/settings/costs",
  seed,
}: {
  data: CostsViewData
  /** 탭 · 쪽 주소의 앞(상태 견본은 견본 주소) */
  path?: string
  seed?: Seed
}) {
  const router = useRouter()
  const viewer = data.role === "viewer"
  const [tab, setTab] = useState<CostTab>(data.tab)
  const [notice, setNotice] = useState<Notice | null>(() =>
    seed === "success" && data.tab !== "targets"
      ? {
          tone: "success",
          title: C.saved(data.today),
          description: C.savedNote,
        }
      : null,
  )
  const be = data.breakeven

  return (
    <OverviewPage
      width="full"
      header={{ title: C.title, description: C.description }}
      notice={
        viewer ? (
          <ViewerNotice what={C.viewerWhat} />
        ) : notice ? (
          <Alert
            tone={notice.tone}
            title={notice.title}
            description={notice.description}
            live="status"
          />
        ) : undefined
      }
    >
      <Section
        title={C.breakeven.title}
        description={
          be.ok && be.data
            ? C.breakeven.description(be.data.from, be.data.to)
            : undefined
        }
      >
        {!be.ok ? (
          <Retry title={C.breakeven.error} />
        ) : be.data === null ? (
          <Alert tone="info" title={C.breakeven.none} />
        ) : (
          <DataTable
            label={C.breakeven.title}
            variant="flush"
            columns={[
              {
                id: "brand",
                label: C.breakeven.cols.brand,
                cell: (r) => <Truncate maxWidth="18rem">{r.name}</Truncate>,
                isRowHeader: true,
              },
              {
                id: "margin",
                label: C.breakeven.cols.margin,
                cell: (r) => (r.margin === null ? NONE : `${r.margin}%`),
                isNumeric: true,
              },
              {
                id: "roas",
                label: C.breakeven.cols.roas,
                cell: (r) =>
                  r.why === "noSales"
                    ? C.breakeven.noSales
                    : r.why === "loss"
                      ? C.breakeven.loss
                      : (r.roas ?? NONE),
                isNumeric: true,
              },
            ]}
            rows={be.data.rows.map((r) => ({ ...r, id: r.brand }))}
            minWidth={480}
          />
        )}
      </Section>
      <Tabs
        label={C.tabsLabel}
        variant="underline"
        selectedKey={tab}
        onSelectionChange={(k) => {
          setTab(k as CostTab)
          setNotice(null)
          router.replace(`${path}?tab=${String(k)}`, { scroll: false })
        }}
        items={[
          ...KINDS.map((kind) => ({
            id: kind,
            label: C.kinds[kind].tab,
            content: data.kinds.ok ? (
              <CostTabView
                kind={kind}
                data={data.kinds.data[kind]}
                today={data.today}
                page={kind === data.tab ? data.page : 1}
                viewer={viewer}
                onNotice={setNotice}
                path={path}
                seed={kind === data.tab ? seed : undefined}
              />
            ) : (
              <Retry title={C.error(C.kinds[kind].tab)} />
            ),
          })),
          {
            id: "targets",
            label: C.targetsTab,
            content: (
              <TargetsTabView
                data={data}
                rows={data.targets.ok ? data.targets.data : null}
                viewer={viewer}
                seed={data.tab === "targets" ? seed : undefined}
              />
            ),
          },
        ]}
      />
    </OverviewPage>
  )
}

/** 로딩 — 칸 모양 자리(명세 로딩 상태) */
export function CostsLoading() {
  return (
    <OverviewPage
      width="full"
      header={{ title: C.title, description: C.description }}
      loading={{ label: C.loading }}
    >
      <Section title={C.breakeven.title}>
        <Skeleton lines={2} />
      </Section>
      <Section title={C.kinds.fee_rate.title}>
        <Skeleton lines={5} />
      </Section>
      <Section title={C.history.title}>
        <Skeleton lines={4} />
      </Section>
    </OverviewPage>
  )
}
