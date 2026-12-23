"use client"
// SC-11 입금 대조 — 고른 시안 W13(app/design/sian/screens/w13-recon.tsx ReconListSian · 와이어프레임 recon)
// 머리(마지막으로 받은 시각 · CSV) → 알림(조회자 · 기간 거절 · 내려받기 실패) → 요약 띠 → 상태 탭 → 거르기 줄 → 한 표 → 쪽 넘김
// 줄을 누르면 목록 위 오른쪽 서랍(SC-11.1 · 주소 ?case= — 링크 복사 · 뒤로 가기)
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  AlertList,
  DataTable,
  DateRangePicker,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  ListPage,
  Pagination,
  Row,
  Stack,
  StatTiles,
  StatusIcon,
  Tabs,
  TextLink,
  dateRangeText,
  dateTimeText,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { overlayInUrl } from "@/lib/client/url-overlay"
import {
  OPEN_KINDS,
  RECON_PAGE_SIZE,
  RECON_TABS,
  presetRange,
  staleSources,
  reconExportHref,
  reconSearch,
  type ReconQuery,
  type ReconTab,
} from "@/lib/data/recon-query"
import type { ReconPage, ReconRow } from "@/lib/data/recon"
import { downloadChecked } from "../export-actions"
import { CaseDrawer, type DrawerSample } from "./case-drawer"
import { day, period, placeOf, signed, statusOf, won } from "./format"
import type { DrawerCase } from "./page"

const R = COPY.screens.recon
const F = R.filter
const PRESETS = ["d30", "month", "last", "d90"] as const

/** 상태 칸 — 아이콘 + 글 */
export function StatusCell({
  r,
}: {
  r: Pick<ReconRow, "status" | "resolved" | "matchKind">
}) {
  const v = statusOf(r)
  return (
    <Row gap="tight" align="center">
      <StatusIcon kind={v.kind} size={16} />
      <span>{v.label}</span>
    </Row>
  )
}

export function ReconView({
  page,
  query,
  rejected,
  today,
  role,
  drawer,
  sample,
}: {
  page: ReconPage | { error: true }
  query: ReconQuery
  rejected: { from: string; to: string } | null
  today: string
  role: "admin" | "viewer"
  drawer: DrawerCase | null
  /** 견본 쪽만 — 서랍 안 누른 뒤의 모습 */
  sample?: DrawerSample
}) {
  const router = useRouter()
  const path = usePathname()
  const [picked, setPicked] = useState<string | null>(null)
  const [opening, startOpen] = useTransition()
  const [csvFailed, setCsvFailed] = useState(false)
  const go = (patch: Partial<ReconQuery>) =>
    router.push(
      `${path}${reconSearch(query, { page: 1, case: null, step: null, ...patch })}`,
      { scroll: false },
    )
  const caseHref = (id: string | null, step: ReconQuery["step"] = null) =>
    `${path}${reconSearch(query, { case: id, step })}`
  const openCase = (id: string, step: ReconQuery["step"] = null) => {
    setPicked(id)
    startOpen(() => router.push(caseHref(id, step), { scroll: false }))
  }
  const closeCase = () => {
    setPicked(null)
    // 여는 이동이 아직 끝나지 않았으면(주소가 아직 바뀌기 전) 닫기 이동으로 덮어씀 — 안 그러면 늦게 끝난 열기가 서랍을 다시 띄움(R-320)
    if (opening || overlayInUrl(path, "case"))
      startOpen(() => router.push(caseHref(null), { scroll: false }))
  }
  const drawerCase = picked === null && opening ? null : drawer
  const drawerLoading =
    opening &&
    picked !== null &&
    !(drawer && "data" in drawer && drawer.data.id === picked)

  const ok = "error" in page ? null : page
  const stale = ok ? staleSources(ok.statementSources, today) : []
  const range = (r: [string, string]) =>
    dateRangeText(r[0], r[1], { style: "short", today })

  const cols: Column<ReconRow>[] = [
    {
      id: "payDate",
      label: R.cols.payDate,
      cell: (r) => day(r.payDate),
      isNowrap: true,
    },
    {
      id: "source",
      label: R.cols.source,
      cell: (r) => (
        <Stack gap="tight">
          <TextLink
            href={caseHref(r.id)}
            variant="cell"
            scroll={false}
            onClick={(e) => {
              // 같은 탭 이동만 가로채 서랍을 바로 연다(새 탭 · 보조 키 · 가운데 단추는 링크 그대로)
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
              e.preventDefault()
              openCase(r.id)
            }}
          >
            {placeOf(r)}
          </TextLink>
          <small>
            {period(r.periodFrom, r.periodTo) ?? R.cols.noStatement}
            {r.statements > 1 ? ` · ${R.cols.more(r.statements - 1)}` : ""}
          </small>
        </Stack>
      ),
      isRowHeader: true,
    },
    {
      id: "expected",
      label: R.cols.expected,
      cell: (r) => (r.expected === null ? "—" : won(r.expected)),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "receivedOn",
      label: R.cols.receivedOn,
      cell: (r) =>
        day(r.receivedOn) + (r.txns > 1 ? ` · ${R.cols.more(r.txns - 1)}` : ""),
      isNowrap: true,
    },
    {
      id: "received",
      label: R.cols.received,
      cell: (r) => (r.received === null ? "—" : won(r.received)),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "counterparty",
      label: R.cols.counterparty,
      cell: (r) => r.counterparty ?? "—",
      isNowrap: true,
    },
    {
      id: "diff",
      label: R.cols.diff,
      cell: (r) => (r.status === "waiting" ? "—" : signed(r.diff)),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "status",
      label: R.cols.status,
      cell: (r) => <StatusCell r={r} />,
      isNowrap: true,
    },
  ]

  const filters = ok ? (
    <FilterBar label={F.label}>
      <DateRangePicker
        label={F.period}
        value={{ from: query.from, to: query.to }}
        maxValue={today}
        presets={PRESETS.map((p) => {
          const r = presetRange(p, today)
          return {
            label: `${F.presets[p]}(${range(r)})`,
            value: { from: r[0], to: r[1] },
          }
        })}
        onChange={(v) => {
          if (!v.from || !v.to) return
          const named = PRESETS.find((p) => {
            const r = presetRange(p, today)
            return r[0] === v.from && r[1] === v.to
          })
          go({ preset: named ?? "custom", from: v.from, to: v.to })
        }}
      />
      <FilterPick
        label={F.source}
        clearable={false}
        value={query.source ?? "all"}
        options={[
          { value: "all", label: F.allSources },
          ...ok.malls.map((m) => ({ value: m.code, label: m.name })),
        ]}
        onChange={(v) => go({ source: !v || v === "all" ? null : v })}
      />
      <FilterPick
        label={F.brand}
        clearable={false}
        value={query.brand ?? "all"}
        options={[
          { value: "all", label: F.allBrands },
          ...ok.brands.map((b) => ({ value: b.id, label: b.name })),
        ]}
        onChange={(v) => go({ brand: !v || v === "all" ? null : v })}
      />
      <FilterPick
        label={F.kind}
        clearable={false}
        value={query.kind ?? "all"}
        options={[
          { value: "all", label: F.allKinds },
          ...OPEN_KINDS.map((k) => ({ value: k, label: R.status[k] })),
        ]}
        onChange={(v) =>
          go({
            kind: !v || v === "all" ? null : (v as ReconQuery["kind"]),
          })
        }
      />
    </FilterBar>
  ) : null

  const body = ok ? (
    <Stack gap="card">
      {filters}
      <DataTable
        label={R.cols.label}
        variant="flush"
        columns={cols}
        rows={ok.rows}
        narrow="list"
        minWidth={920}
        empty={
          <EmptyState
            variant="line"
            title={R.tableEmpty.title}
            description={R.tableEmpty.description}
          />
        }
      />
      {ok.pages > 1 ? (
        <Pagination
          page={ok.page}
          size={RECON_PAGE_SIZE}
          total={ok.total}
          hrefFor={(n) =>
            `${path}${reconSearch(query, { page: n, case: null, step: null })}`
          }
          label={R.pages}
        />
      ) : null}
    </Stack>
  ) : null

  const noticeItems = [
    role === "viewer" ? (
      <Alert
        key="viewer"
        tone="info"
        title={R.viewerNotice.title}
        description={R.viewerNotice.description}
      />
    ) : null,
    rejected ? (
      <Alert
        key="rejected"
        tone="danger"
        title={R.rangeRejected.title}
        description={R.rangeRejected.description(
          rejected.from || "—",
          rejected.to || "—",
        )}
      />
    ) : null,
    csvFailed ? <Alert key="csv" tone="danger" title={R.csvFailed} /> : null,
    stale.length > 0 ? (
      <Alert
        key="stale"
        tone="warning"
        title={
          stale.length === 1
            ? R.stale.one(stale[0]!.name, stale[0]!.days)
            : R.stale.many(stale.length)
        }
        description={R.stale.description(
          stale.map((x) => x.mallName ?? x.name).join(" · "),
        )}
      >
        {stale.length > 1 ? (
          <AlertList items={stale.map((x) => R.stale.item(x.name, x.days))} />
        ) : null}
      </Alert>
    ) : null,
  ].filter(Boolean)
  const notice = noticeItems.length ? (
    <Stack gap="item">{noticeItems}</Stack>
  ) : undefined

  const nothing =
    ok !== null && ok.counts.all === 0 && ok.lastAt.bank === null && !rejected

  return (
    <ListPage
      width="full"
      header={{
        title: R.title,
        description: ok
          ? R.description(
              ok.lastAt.bank ? dateTimeText(ok.lastAt.bank) : null,
              ok.lastAt.statement ? dateTimeText(ok.lastAt.statement) : null,
            )
          : undefined,
      }}
      secondaryActions={[
        {
          label: R.csv,
          onPress: () => {
            setCsvFailed(false)
            void downloadChecked(reconExportHref(query)).then((done) =>
              setCsvFailed(!done),
            )
          },
        },
      ]}
      {...(notice ? { notice } : {})}
    >
      {!ok ? (
        <ErrorState
          variant="block"
          title={R.readFailed}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      ) : nothing ? (
        <EmptyState
          title={R.empty.title}
          description={R.empty.description}
          level={2}
          actions={
            role === "admin" ? (
              <TextLink href="/connections/new/bank">{R.empty.action}</TextLink>
            ) : undefined
          }
        />
      ) : (
        <>
          <StatTiles
            label={R.summary.label}
            tiles={[
              {
                id: "expected",
                label: R.summary.expected,
                value: ok.summary.expected,
                unit: COPY.unit.won,
                hint: R.summary.count(ok.summary.expectedCount),
              },
              {
                id: "matched",
                label: R.summary.matched,
                value: ok.summary.matched,
                unit: COPY.unit.won,
                hint: R.summary.count(ok.summary.matchedCount),
              },
              {
                id: "open",
                label: R.summary.open,
                value: ok.summary.open,
                unit: COPY.unit.count,
                hint: R.summary.waitingApart(ok.summary.waiting),
              },
              {
                id: "diff",
                label: R.summary.diff,
                value: signed(ok.summary.diff),
                ...(ok.summary.diff < 0 ? { tone: "danger" as const } : {}),
                hint: R.summary.diffHint,
              },
            ]}
          />
          <Tabs
            label={R.tabs.label}
            variant="underline"
            selectedKey={query.tab}
            onSelectionChange={(k) =>
              go({ tab: String(k) as ReconTab, kind: query.kind })
            }
            items={RECON_TABS.map((t) => ({
              id: t,
              label: `${R.tabs[t]} ${ok.counts[t].toLocaleString("ko-KR")}`,
              content: t === query.tab ? body : null,
            }))}
          />
        </>
      )}
      <CaseDrawer
        drawer={drawerCase}
        loading={drawerLoading || !!sample?.loading}
        role={role}
        step={query.step}
        onClose={closeCase}
        {...(sample ? { sample } : {})}
        onMoved={(id) => (id ? openCase(id) : closeCase())}
        onStep={(step) => {
          if (drawerCase && "data" in drawerCase)
            openCase(drawerCase.data.id, step)
        }}
      />
    </ListPage>
  )
}
