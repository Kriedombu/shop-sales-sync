"use client"
// SC-6 연결 목록 — 시안 B ConnectionsScreen(ListPage full · 거르기 한 줄 · 표 flush · 쪽 넘김 20곳)
// 열: 연결(상세 링크) · 종류 · 주기 · 마지막 수집 · 반영 기준(REQ-30 — 시안에 없던 열을 명세대로 더함) · 다음 수집(REQ-35) · 상태(REQ-44)
// 조회자: 주 동작 없이 보조 동작 비활성 + 「관리자만 할 수 있습니다」(kui 제약 6 — 주 동작에 비활성이 없음)
import { usePathname, useRouter } from "next/navigation"
import {
  Alert,
  ButtonLink,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  ListPage,
  Pagination,
  SearchField,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  TextLink,
  Truncate,
  type Column,
  type StatusTone,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  CONN_KINDS,
  CONN_STATES,
  CONNECTIONS_PAGE_SIZE,
  connSearch,
  type ConnFilter,
  type ConnState,
} from "@/lib/data/connections-query"
import type { ConnView } from "./conn-view"

const C = COPY.screens.connections

export type ConnList =
  | {
      rows: ConnView[]
      total: number
      all: number
      sales: number
      ad: number
      settlement: number
      bank: number
      failed: number
      page: number
    }
  | { error: true }

export function ConnBadge({
  state,
  auto,
}: {
  state: ConnState
  auto?: boolean
}) {
  return (
    <StatusBadge tone={C.stateTone[state] as StatusTone}>
      {auto ? C.autoPaused : C.states[state]}
    </StatusBadge>
  )
}
/** 상태 열의 fit — 가장 긴 배지에 맞춘다 */
export const CONN_STATE_FIT = [
  ...CONN_STATES.map((s) => <ConnBadge key={s} state={s} />),
  <ConnBadge key="auto" state="paused" auto />,
]

const COLS: Column<ConnView>[] = [
  {
    id: "name",
    label: C.cols.name,
    cell: (r) => (
      <TextLink href={`/connections/${r.id}`}>
        <Truncate maxWidth="22rem">{r.name}</Truncate>
      </TextLink>
    ),
    isRowHeader: true,
  },
  { id: "kind", label: C.cols.kind, cell: (r) => r.kind, isNowrap: true },
  { id: "every", label: C.cols.every, cell: (r) => r.every, isNowrap: true },
  { id: "last", label: C.cols.last, cell: (r) => r.last, isNowrap: true },
  {
    id: "reflected",
    label: C.cols.reflected,
    cell: (r) => r.reflected,
    isNowrap: true,
  },
  { id: "next", label: C.cols.next, cell: (r) => r.next, isNowrap: true },
  {
    id: "state",
    label: C.cols.state,
    cell: (r) => <ConnBadge state={r.state} auto={r.auto} />,
    fit: CONN_STATE_FIT,
  },
]

export function ConnectionsView({
  list,
  filter,
  viewer,
}: {
  list: ConnList
  filter: ConnFilter
  viewer: boolean
}) {
  const router = useRouter()
  const path = usePathname()
  const go = (f: Partial<ConnFilter>) =>
    router.push(`${path}${connSearch({ ...filter, page: 1, ...f })}`, {
      scroll: false,
    })
  const empty = !("error" in list) && list.all === 0
  const filtered =
    filter.q !== "" || filter.kind !== "all" || filter.state !== "all"
  const fileHref = `/connections${connSearch({ ...filter, page: 1, kind: "file" })}`
  return (
    <ListPage
      width="full"
      header={{
        title: C.title,
        description:
          "error" in list
            ? undefined
            : empty
              ? C.empty.title
              : C.description({
                  sales: list.sales,
                  ad: list.ad,
                  settlement: list.settlement,
                  bank: list.bank,
                  file:
                    list.all -
                    list.sales -
                    list.ad -
                    list.settlement -
                    list.bank,
                  failed: list.failed,
                }),
      }}
      {...(viewer || empty
        ? {}
        : { primaryAction: { label: C.add, href: "/connections/new" } })}
      secondaryActions={
        viewer
          ? [
              // 비활성 동작은 누를 수 없음 — 링크 꼴에는 비활성이 없어 press 꼴로
              { label: C.add, onPress: () => undefined, isDisabled: true },
              { label: C.upload, onPress: () => undefined, isDisabled: true },
            ]
          : [{ label: C.upload, href: fileHref }]
      }
      notice={
        viewer ? (
          <Alert
            tone="info"
            title={C.viewer.title}
            description={C.viewer.description(C.viewerList)}
          />
        ) : undefined
      }
    >
      <Stack gap="item">
        <FilterBar label={C.filters}>
          <SearchField
            label={C.search}
            placeholder={C.searchPlaceholder}
            value={filter.q}
            onSearch={(q) => go({ q: q.trim() })}
          />
          <FilterPick
            label={C.kind.label}
            clearable={false}
            value={filter.kind}
            onChange={(v) => go({ kind: (v ?? "all") as ConnFilter["kind"] })}
            options={CONN_KINDS.map((k) => ({
              value: k,
              label: C.kind[k],
            }))}
          />
          <FilterPick
            label={C.stateFilter.label}
            clearable={false}
            value={filter.state}
            onChange={(v) => go({ state: (v ?? "all") as ConnFilter["state"] })}
            options={[
              { value: "all", label: C.stateFilter.all },
              ...CONN_STATES.map((s) => ({ value: s, label: C.states[s] })),
            ]}
          />
        </FilterBar>
        {"error" in list ? (
          <ErrorState
            variant="block"
            title={C.error}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : empty ? (
          <EmptyState
            variant="card"
            title={C.empty.title}
            description={C.empty.description}
            level={2}
            {...(viewer
              ? {}
              : {
                  actions: (
                    <ButtonLink href="/connections/new">{C.add}</ButtonLink>
                  ),
                })}
          />
        ) : list.total === 0 ? (
          <EmptyState
            variant="card"
            title={C.none}
            description={filtered ? C.noneHelp : undefined}
            level={2}
            actions={
              <ButtonLink href={path} variant="secondary">
                {C.clear}
              </ButtonLink>
            }
          />
        ) : (
          <>
            <DataTable
              label={C.table}
              variant="flush"
              columns={COLS}
              rows={list.rows}
              minWidth={880}
            />
            {list.total > CONNECTIONS_PAGE_SIZE ? (
              <Pagination
                page={list.page}
                size={CONNECTIONS_PAGE_SIZE}
                total={list.total}
                hrefFor={(n) => `${path}${connSearch({ ...filter, page: n })}`}
                label={C.pages}
              />
            ) : null}
          </>
        )}
      </Stack>
    </ListPage>
  )
}

/** 불러오는 중(loading.tsx) — 머리 · 줄 모양 뼈대(SkeletonGroup — 처음 까닭인 kui 제약 8 · 9는 v0.12.0에서 고쳐짐 · 꼴은 판정 J-35) */
export function ConnectionsLoading() {
  return (
    <ListPage width="full" header={{ title: C.title }}>
      <SkeletonGroup label={C.loading}>
        <Skeleton lines={6} />
      </SkeletonGroup>
    </ListPage>
  )
}
