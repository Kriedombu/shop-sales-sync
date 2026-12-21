"use client"

// W14 시안 — 운영 지표(SC-12): 기간 줄 → 지표 칸 넷(실패율 분모 부글) → 기준 각주 → 그래프 카드 둘 → 곳별 표.
// 구조는 와이어프레임 W14a(app/design/wire/metrics), 모양은 시안 B · 팔레트 2 — 지표 칸 · 그래프 칸은 SC-2 통합 매출과 같음(D-025)
// 지금 판에 없는 꼴(근사 · 디자인 시스템 요청 후보): 누적 막대 → 실행 수 막대 + 실패 수 막대 둘 · 선 둘 그래프 → AreaChart 비교 선 ·
// 지표 칸 이름 옆 도움말(ⓘ) → 칸 아래 기준 각주 글
import {
  Alert,
  AreaChart,
  Bars,
  DataTable,
  EmptyState,
  OverviewPage,
  Prose,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  TextLink,
  dateText,
  type Column,
} from "kriedombu-ui"
import type { ViewState } from "../states"
import {
  METRIC_DAYS,
  METRIC_SOURCES,
  rate,
  secs,
  type MetricSource,
} from "../w13-data"
import { Block, NotApplicable, PeriodFilterBar, RetryBlock } from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }

const LAST: Record<
  MetricSource["last"],
  { label: string; tone: "success" | "danger" | "neutral" }
> = {
  ok: { label: "성공", tone: "success" },
  fail: { label: "끝내 실패", tone: "danger" },
  stopped: { label: "멈춤", tone: "neutral" },
}

const LONG_NAME = "모의몰 P 겨울 시즌 한정 협업 라인 해외 직구 전용관"

/** 많음 — 최근 30일 */
const DAYS_30 = Array.from({ length: 30 }, (_, i) => {
  const d = METRIC_DAYS[i % METRIC_DAYS.length] as (typeof METRIC_DAYS)[number]
  const day = new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10)
  return { ...d, label: dateText(day, { style: "short" }) }
})

export function MetricsSian(p: Props) {
  const s = p.state
  const many = s === "many"
  const empty = s === "empty"
  const days = many ? DAYS_30 : METRIC_DAYS
  const runs = days.reduce((a, d) => a + d.ok + d.fail, 0)
  const fails = days.reduce((a, d) => a + d.fail, 0)
  const sources = (
    many
      ? [
          ...METRIC_SOURCES,
          ...METRIC_SOURCES.slice(0, 4).map((x) => ({
            ...x,
            id: `${x.id}-2`,
            name: x.name.replace("모의몰", "정산서"),
          })),
        ]
      : METRIC_SOURCES
  ).map((x, i) => (s === "long" && i === 0 ? { ...x, name: LONG_NAME } : x))
  const cols: Column<MetricSource>[] = [
    { id: "name", label: "곳", cell: (r) => r.name, isRowHeader: true },
    {
      id: "last",
      label: "마지막 상태",
      cell: (r) => (
        <StatusBadge tone={LAST[r.last].tone}>{LAST[r.last].label}</StatusBadge>
      ),
      isNowrap: true,
    },
    {
      id: "runs",
      label: "실행 수",
      cell: (r) => r.runs.toLocaleString("ko-KR"),
      isNumeric: true,
    },
    {
      id: "rate",
      label: "실패율",
      cell: (r) =>
        r.fails === 0 ? (
          `0.0% (0 / ${r.runs})`
        ) : (
          <TextLink
            href={`${p.base}/collect?source=${r.id}&status=fail`}
            variant="cell"
          >
            {`${rate(r.fails, r.runs)} (${r.fails} / ${r.runs})`}
          </TextLink>
        ),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "p50",
      label: "걸린 시간 · 중앙값",
      cell: (r) => secs(r.p50),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "p95",
      label: "95번째 백분위",
      cell: (r) => secs(r.p95),
      isNumeric: true,
      isNowrap: true,
    },
    {
      id: "rows",
      label: "처리 건수",
      cell: (r) => r.rows.toLocaleString("ko-KR"),
      isNumeric: true,
    },
    {
      id: "lastAt",
      label: "마지막 실행",
      cell: (r) => r.lastAt,
      isNowrap: true,
    },
  ]
  const noRuns = (
    <EmptyState variant="line" title="이 기간에 수집 실행이 없습니다" />
  )
  return (
    <OverviewPage
      width="full"
      header={{
        title: "운영 지표",
        description: "수집 실패율 · 걸린 시간 — 곳별 · 날별",
      }}
      notice={
        s === "base" ? (
          <Alert
            tone="warning"
            title="정산서 P 연결이 멈춰 있습니다"
            description="12.20 05:30 뒤로 실행이 없습니다. 이 기간 숫자에서 정산서 P는 12.20까지입니다."
          />
        ) : s === "success" ? (
          <NotApplicable
            state={s}
            reason="운영 지표는 보기만 하는 쪽입니다 — 바꾸는 동작이 없습니다."
          />
        ) : s === "forbidden" ? (
          <NotApplicable
            state={s}
            reason="조회자 · 관리자 모두 같은 숫자를 봅니다(바꾸는 동작 없음)."
          />
        ) : s === "rejected" ? (
          <Alert
            tone="danger"
            title="직접 고르는 기간은 31일까지입니다"
            description="2026.10.01 - 2026.12.21(82일)을 골랐습니다. 최근 7일로 되돌렸습니다."
          />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "운영 지표를 불러오는 중" } }
        : {})}
    >
      <PeriodFilterBar
        label="기간"
        presets={[
          { value: "today", label: "오늘" },
          { value: "7", label: "최근 7일(12.15 - 12.21)" },
          { value: "30", label: "최근 30일(11.22 - 12.21)" },
        ]}
        defaultValue={many ? "30" : "7"}
        range={{ from: "2026-12-15", to: "2026-12-21" }}
      />
      <Stack gap="item">
        <StatTiles
          label="이 기간 지표"
          isLoading={s === "loading"}
          tiles={[
            {
              id: "rate",
              label: "실패율",
              value: empty ? "–" : rate(fails, runs),
              hint: empty ? "실행 없음" : `실패 ${fails} / 전체 ${runs}`,
            },
            {
              id: "rows",
              label: "처리 건수",
              value: empty ? null : many ? 181_904 : 42_234,
              unit: "건",
              hint: "받은 줄 수",
            },
            {
              id: "p50",
              label: "걸린 시간 · 중앙값",
              value: empty ? "–" : secs(38),
              hint: "작업 시작 → 끝",
            },
            {
              id: "p95",
              label: "걸린 시간 · 95번째 백분위",
              value: empty ? "–" : secs(118),
              hint: "작업 시작 → 끝",
            },
          ]}
        />
        <Prose>
          <p>
            <small>
              실패 = 다시 시도까지 끝내 실패한 작업 · 걸린 시간 = 작업 시작부터
              끝까지 · 사람이 취소한 작업은 셈에서 뺍니다 · 95번째 백분위 =
              100번 가운데 95번째로 오래 걸린 작업
            </small>
          </p>
        </Prose>
      </Stack>
      <Split layout="half">
        <Block
          flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
          title="날별 실행 수"
          description={
            empty ? undefined : `실행 ${runs}번 가운데 실패 ${fails}번`
          }
        >
          {s === "error" ? (
            <RetryBlock title="날별 실행 수를 불러오지 못했습니다" />
          ) : empty ? (
            noRuns
          ) : (
            <Stack gap="item">
              <Bars
                name="실행 수"
                isInteger
                data={days.map((d) => ({
                  label: d.label,
                  value: d.ok + d.fail,
                }))}
              />
              <Bars
                name="실패 수"
                isInteger
                height={120}
                data={days.map((d) => ({
                  label: d.label,
                  value: d.fail,
                  tone: "danger" as const,
                }))}
              />
            </Stack>
          )}
        </Block>
        <Block
          flat={false}
          title="날별 걸린 시간"
          description={empty ? undefined : "중앙값 · 95번째 백분위(초)"}
        >
          {s === "error" ? (
            <RetryBlock title="날별 걸린 시간을 불러오지 못했습니다" />
          ) : empty ? (
            noRuns
          ) : (
            <AreaChart
              name="중앙값"
              isInteger
              format={(v) => secs(v)}
              data={days.map((d) => ({ label: d.label, value: d.p50 }))}
              compare={{
                name: "95번째 백분위",
                data: days.map((d) => ({ label: d.label, value: d.p95 })),
              }}
            />
          )}
        </Block>
      </Split>
      <Block flat={p.table === "flush"} title="곳별">
        {s === "error" ? (
          <RetryBlock title="곳별 지표를 불러오지 못했습니다" />
        ) : (
          <DataTable
            label="곳별 운영 지표"
            variant={p.table}
            columns={cols}
            rows={empty || s === "loading" ? [] : sources}
            isLoading={s === "loading"}
            skeletonRows={7}
            narrow="list"
            empty={noRuns}
            minWidth={980}
          />
        )}
      </Block>
    </OverviewPage>
  )
}
