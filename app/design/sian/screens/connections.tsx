"use client"

// 시안 SC-6 연결 목록 · 상세 — 구조는 와이어프레임(app/design/wire/connections/*) 그대로
// 목록: 제목 줄(연결 추가 · 파일 올리기) → 검색 · 거르기 → 연결 표(상태 배지 · 마지막 · 다음 수집)
// 상세: 머리(이름 · 소스 → 목적지 · 상태 배지 · 지금 수집 · 멈추기 · 다시 연결) → 밑줄 탭(P10-1) 개요 · 수집 기록 · 설정
// 수집 기록 · 설정 탭 내용은 W8(SC-6.3 · SC-6.4 — w8-connections.tsx)
// 상태 8종(?state=)은 SC-2 · SC-3과 같은 원칙(빈 → 첫 동작 하나 · 거절 → 「찾을 수 없습니다」 · 오류 → 그 칸만 다시 시도
// · 권한 없음 → 바꾸는 동작 비활성 + 까닭 · 많음 → 한 쪽 20줄 · 긴 문자열 → 표 칸 한 줄 자름)
import { useSearchParams } from "next/navigation"
import {
  Alert,
  Bars,
  ButtonLink,
  DataTable,
  DetailPage,
  EmptyState,
  FilterPick,
  FilterBar,
  ListPage,
  Pagination,
  SearchField,
  Skeleton,
  Stack,
  StatTiles,
  Tabs,
  TextLink,
  type Column,
  type SecondaryAction,
} from "kriedombu-ui"
import {
  CONNECTIONS,
  CONNECTIONS_20,
  CONNECTIONS_TOTAL,
  HOURS,
  LONG,
  type State,
} from "../data"
import type { ViewState } from "../states"
import { ConnHistory, ConnSettings } from "./w8-connections"
import {
  Block,
  Cut,
  noop,
  NotFoundBlock,
  PeriodFilterBar,
  RetryBlock,
  STATE_FIT,
  StateBadge,
  ViewerNotice,
} from "./parts"

export type Cn = Omit<(typeof CONNECTIONS)[number], "state"> & {
  state: State
}

export function ConnectionsScreen({
  base,
  table,
  state,
  extraRows = [],
}: {
  base: string
  table: "card" | "flush"
  state: ViewState
  /** W13 — 목록 맨 위에 더할 줄(통장 연결 SC-6.7의 은행 계정 줄) */
  extraRows?: readonly Cn[]
}) {
  const B = `${base}/connections`
  const viewer = state === "forbidden"
  const many = state === "many"
  const cols: Column<Cn>[] = [
    {
      id: "name",
      label: "연결",
      cell: (r) => (
        <TextLink href={`${B}/detail`}>
          <Cut max="22rem">{r.name}</Cut>
        </TextLink>
      ),
      isRowHeader: true,
    },
    { id: "kind", label: "종류", cell: (r) => r.kind, isNowrap: true },
    { id: "every", label: "주기", cell: (r) => r.every, isNowrap: true },
    { id: "last", label: "마지막 수집", cell: (r) => r.last, isNowrap: true },
    { id: "next", label: "다음 수집", cell: (r) => r.next },
    {
      id: "state",
      label: "상태",
      cell: (r) => <StateBadge state={r.state} />,
      fit: STATE_FIT,
    },
  ]
  const rows: readonly Cn[] = many
    ? CONNECTIONS_20
    : state === "long"
      ? CONNECTIONS.map((c, i) =>
          i === 1 ? { ...c, name: LONG.connection } : c,
        )
      : CONNECTIONS
  const secondaryActions: SecondaryAction[] = viewer
    ? [
        { label: "연결 추가", onPress: noop, isDisabled: true },
        { label: "파일 올리기", onPress: noop, isDisabled: true },
      ]
    : [{ label: "파일 올리기", href: B }]

  if (state === "rejected")
    return (
      <ListPage width="full" header={{ title: "연결" }}>
        <NotFoundBlock what="고객사의 연결" />
      </ListPage>
    )

  return (
    <ListPage
      width="full"
      header={{
        title: "연결",
        description:
          state === "empty"
            ? "아직 연결이 없습니다"
            : many
              ? `판매 채널 · 광고 매체 ${CONNECTIONS_TOTAL}곳 · 끝내 실패 1곳`
              : "판매 채널 3곳 · 광고 매체 2곳 · 끝내 실패 1곳",
      }}
      {...(viewer || state === "empty"
        ? {}
        : { primaryAction: { label: "연결 추가", href: B } })}
      secondaryActions={secondaryActions}
      notice={
        viewer ? (
          <ViewerNotice what="연결 추가 · 파일 올리기 · 다시 연결" />
        ) : state === "success" ? (
          <Alert
            tone="success"
            title="연결을 더했습니다 — 모의몰 C · 브랜드 A2"
            description="지금 지난 90일을 받는 중입니다. 다음부터는 하루 두 번 받습니다."
          />
        ) : undefined
      }
      {...(state === "loading"
        ? { loading: { label: "연결을 불러오는 중" } }
        : {})}
    >
      {state === "loading" ? (
        <DataTable
          label="연결 목록"
          variant={table}
          columns={cols}
          rows={[]}
          isLoading
          skeletonRows={5}
          minWidth={720}
        />
      ) : state === "empty" ? (
        <EmptyState
          title="아직 연결이 없습니다"
          description="판매 채널이나 광고 매체를 연결하면 하루 두 번 매출 · 광고비를 받습니다."
          level={2}
          actions={<ButtonLink href={B}>연결 추가</ButtonLink>}
        />
      ) : (
        <>
          <FilterBar label="연결 거르기">
            <SearchField label="연결 이름" placeholder="모의몰 P …" />
            <FilterPick
              label="종류"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "종류 전체" },
                { value: "ch", label: "판매 채널" },
                { value: "md", label: "광고 매체" },
              ]}
            />
            <FilterPick
              label="상태"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "상태 전체" },
                { value: "ok", label: "정상" },
                { value: "fail", label: "끝내 실패" },
                { value: "paused", label: "멈춤" },
              ]}
            />
          </FilterBar>
          {state === "error" ? (
            <RetryBlock title="연결 목록을 불러오지 못했습니다" />
          ) : (
            <DataTable
              label="연결 목록"
              variant={table}
              columns={cols}
              rows={[...extraRows, ...rows]}
              minWidth={720}
            />
          )}
          {many ? (
            <Pagination
              page={1}
              size={20}
              total={CONNECTIONS_TOTAL}
              hrefFor={(p) => `${B}?state=many&page=${p}`}
              label="연결 쪽"
            />
          ) : null}
        </>
      )}
    </ListPage>
  )
}

export function ConnectionDetailScreen({
  base,
  table,
  state,
  tab: fixedTab,
  done,
  head,
}: {
  base: string
  table: "card" | "flush"
  state: ViewState
  /** W8 — 탭마다 따로 찍는 주소(/connections/detail/history · /settings) */
  tab?: "overview" | "history" | "settings"
  /** W8 창 · 서랍의 성공 — 창이 닫힌 뒤 이 쪽 위에 보일 알림(없으면 이 쪽의 성공) */
  done?: { title: string; description: string }
  /** W13 — 다른 계정의 머리(통장 연결 SC-6.7의 은행 계정) */
  head?: { title: string; meta: string }
}) {
  const B = `${base}/connections/detail`
  const queryTab = useSearchParams()?.get("tab") ?? null
  const tab = fixedTab ?? queryTab
  const viewer = state === "forbidden"
  const empty = state === "empty"
  const many = state === "many"
  const long = state === "long"

  if (state === "rejected")
    return (
      <DetailPage width="full" header={{ title: "연결 상세" }}>
        <NotFoundBlock what="연결" />
      </DetailPage>
    )

  const secondaryActions: SecondaryAction[] = viewer
    ? [
        { label: "지금 수집", onPress: noop, isDisabled: true },
        { label: "멈추기", onPress: noop, isDisabled: true },
        { label: "다시 연결", onPress: noop, isDisabled: true },
      ]
    : [
        { label: "멈추기", href: B },
        { label: "다시 연결", href: B },
      ]

  // 개요 — 와이어프레임 순서: 기간 고르기 → 시간축 그림(최근 실행) → 요약 칸 → 해결 안내.
  // 요약 칸은 자세한 탭으로 잇는 링크 꼴(읽기 꼴은 240 auto-fill이라 4칸이 1280에서 3 + 1로 떨어진다 — kriedombu-ui 결함 후보)
  const tabHref = (tab: string) =>
    `${B}?${state === "base" ? "" : `state=${state}&`}tab=${tab}`
  const overview = (
    <Stack gap="card">
      <PeriodFilterBar
        label="기간"
        presets={[
          { value: "7d", label: "지난 7일(12.12 - 12.18)" },
          { value: "30d", label: "지난 30일(11.19 - 12.18)" },
        ]}
        defaultValue="7d"
        range={{ from: "2026-12-12", to: "2026-12-18" }}
      />
      <Block
        flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
        title="최근 실행"
      >
        {state === "error" ? (
          <RetryBlock title="최근 실행을 불러오지 못했습니다" />
        ) : empty ? (
          <EmptyState
            variant="line"
            title="아직 끝난 실행이 없습니다 — 첫 수집(지난 90일)이 도는 중입니다"
          />
        ) : (
          <Bars
            name="작업 수"
            isInteger
            data={HOURS.map(([label, value, tone]) => ({
              label: `${label}시`,
              value,
              ...(tone ? { tone } : {}),
            }))}
          />
        )}
      </Block>
      <StatTiles
        label="요약 — 칸을 누르면 자세한 탭"
        tiles={[
          {
            id: "fails",
            label: "연속 실패",
            value: empty ? null : 0,
            unit: "번",
            href: tabHref("history"),
          },
          {
            id: "asof",
            label: "반영 기준",
            value: empty ? "" : "12.18 18:03",
            href: tabHref("history"),
          },
          {
            id: "next",
            label: "다음 수집",
            value: empty ? "지금 받는 중" : "12.19 06:00",
            href: tabHref("settings"),
          },
          {
            id: "stop",
            label: "저절로 멈춤",
            value: "연속 3번 실패",
            href: tabHref("settings"),
          },
        ]}
      />
      <Alert
        tone="info"
        title="끝내 실패하면 여기에 해결 안내가 나옵니다"
        description="인증 거절이면 다시 연결, 한도 초과면 다음 예약을 기다리라고 알려 줍니다."
      />
    </Stack>
  )

  return (
    <DetailPage
      width="full"
      header={{
        title: long ? LONG.connection : (head?.title ?? "모의몰 P · 브랜드 A1"),
        meta: head?.meta ?? "모의몰 P → 고객사 A DB · 하루 두 번(06시 · 18시)",
        badge: empty
          ? { tone: "info", label: "첫 수집 중" }
          : { tone: "success", label: "정상" },
      }}
      {...(viewer ? {} : { primaryAction: { label: "지금 수집", href: B } })}
      secondaryActions={secondaryActions}
      notice={
        viewer ? (
          <ViewerNotice what="지금 수집 · 멈추기 · 다시 연결" />
        ) : state === "success" && done ? (
          <Alert
            tone="success"
            title={done.title}
            description={done.description}
          />
        ) : state === "success" ? (
          <Alert
            tone="success"
            title="수집을 시작했습니다"
            description="이 연결만 지금 받습니다. 기록 탭에서 진행을 볼 수 있습니다."
          />
        ) : undefined
      }
      {...(state === "loading"
        ? { loading: { label: "연결 상세를 불러오는 중" } }
        : {})}
    >
      {state === "loading" ? (
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton shape="box" />
          <Skeleton lines={4} />
        </Stack>
      ) : (
        <Tabs
          label="연결 상세"
          variant="underline"
          key={tab ?? "none"}
          defaultSelectedKey={tab ?? (many ? "history" : "overview")}
          items={[
            { id: "overview", label: "개요", content: overview },
            {
              id: "history",
              label: "수집 기록",
              content: <ConnHistory base={base} table={table} state={state} />,
            },
            {
              id: "settings",
              label: "설정",
              content: <ConnSettings base={base} table={table} state={state} />,
            },
          ]}
        />
      )}
    </DetailPage>
  )
}
