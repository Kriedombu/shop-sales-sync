"use client"

// W7 시안 SC-7 비용 · 목표 — 구조는 와이어프레임(app/design/wire/costs/view.tsx · 판정 D-022) 그대로, 모양은 시안 B(평면 · 빽빽) · 팔레트 2
// 제목 줄 → (조회자 문구) → 손익분기 → 밑줄 탭 넷(판매 수수료 · 원가 · 배송비 · 목표)
// 비용 탭: 거르기 · 검색 + 엑셀 · CSV로 넣기 → 그 자리에서 고치는 표 → 바뀐 내역 → 아래 고정 저장 띠(바꾼 곳이 있을 때)
// 목표 탭: 넣은 목표 표(진도 막대) → 목표 넣기 양식(오른쪽 아래 저장 — 시안 대장 P11-1)
// 상태 8종(?state=)은 명세 「SC-7 · SC-9 상태」 표대로
import { useState } from "react"
import {
  Alert,
  AmountInput,
  Button,
  ButtonGroup,
  DataTable,
  EditableTable,
  FileButton,
  FilterBar,
  FilterPick,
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
  type Column,
  type EditableRow,
} from "kriedombu-ui"
import { LONG } from "../data"
import {
  BRANDS,
  BREAKEVEN,
  CHANGES,
  CHANGES_20,
  CHANGES_TOTAL,
  COST_KIND,
  MONTHS,
  TARGETS,
  type CostChange,
  type CostKind,
  type Target,
} from "../settings-data"
import type { ViewState } from "../states"
import { Block, Cut, RetryBlock, ViewerNotice } from "./parts"

export type CostsTab = CostKind | "targets"

const CHANGE_COLS: Column<CostChange>[] = [
  { id: "from", label: "적용 시작일", cell: (r) => r.from, isNowrap: true },
  { id: "target", label: "대상", cell: (r) => r.target, isRowHeader: true },
  { id: "value", label: "값", cell: (r) => r.value, isNowrap: true },
  { id: "by", label: "바꾼 사람", cell: (r) => r.by },
  { id: "at", label: "바꾼 시각", cell: (r) => r.at, isNowrap: true },
]

function CostTab({ kind, state }: { kind: CostKind; state: ViewState }) {
  const k = COST_KIND[kind]
  const viewer = state === "forbidden"
  const empty = state === "empty"
  // 기본 화면은 한 줄을 고치는 중(저장 띠가 보이게) — 첫 줄 새 값 · 새 적용 시작일
  const editing = state === "base" || state === "rejected"
  const [cells, setCells] = useState<Record<string, Record<string, string>>>(
    () =>
      Object.fromEntries(
        k.rows.map((r, i) => [
          r.id,
          {
            target:
              state === "long" && i === 0
                ? kind === "commission"
                  ? LONG.channel
                  : LONG.brand
                : r.target,
            from: empty ? "" : editing && i === 0 ? "2026-12-20" : r.from,
            value: empty
              ? ""
              : editing && i === 0
                ? state === "rejected"
                  ? "105"
                  : kind === "shipping"
                    ? "3200"
                    : "10"
                : r.value,
          },
        ]),
      ),
  )
  const changed = editing ? 1 : 0
  const rows: EditableRow[] = k.rows.map((r, i) => {
    const c = cells[r.id]!
    return {
      id: r.id,
      name: c.target!,
      cells: {
        target: { value: c.target!, isReadOnly: true },
        now: { value: empty ? "—" : r.now, isReadOnly: true },
        from: { value: c.from! },
        value:
          state === "rejected" && i === 0
            ? {
                value: c.value!,
                status: "danger",
                message: "0 이상 100 미만으로 넣으세요(소수 넷째 자리까지).",
              }
            : { value: c.value! },
      },
    }
  })
  const many = state === "many"
  return (
    <Stack gap="section">
      {empty ? (
        <Alert
          tone="info"
          title="아직 넣은 비용이 없습니다"
          description={`${k.target}마다 값과 적용 시작일을 넣고 저장하세요. 엑셀 · CSV 파일로 한꺼번에 넣을 수도 있습니다.`}
        />
      ) : null}
      <FilterBar label={`${k.tab} 거르기`}>
        <SearchField label={k.target} placeholder={`${k.target} 이름`} />
        {kind === "commission" ? (
          <FilterPick
            label="브랜드"
            clearable={false}
            defaultValue="all"
            options={[{ value: "all", label: "브랜드 전체" }, ...BRANDS]}
          />
        ) : null}
      </FilterBar>
      {state === "loading" ? (
        <Skeleton lines={k.rows.length + 1} />
      ) : state === "error" ? (
        <RetryBlock title={`${k.tab}를 불러오지 못했습니다`} />
      ) : (
        <Block
          flat
          title={k.title}
          description={`값을 바꾸면 적용 시작일부터 계산에 씁니다. 그 앞 기간 숫자는 바뀌지 않습니다.`}
          actions={
            <FileButton
              aria-label={`${k.tab} 엑셀 · CSV로 넣기`}
              buttonLabel="엑셀 · CSV로 넣기"
              variant="secondary"
              accept=".csv,.xlsx"
              isDisabled={viewer}
            />
          }
        >
          <EditableTable
            label={k.title}
            columns={[
              { id: "target", label: k.target, kind: "read", minWidth: 200 },
              { id: "now", label: "지금 값", kind: "read", minWidth: 96 },
              { id: "from", label: "적용 시작일", kind: "text", minWidth: 132 },
              {
                id: "value",
                label: `새 값(${k.unit})`,
                kind: "number",
                minWidth: 120,
              },
            ]}
            rows={rows}
            isReadOnly={viewer}
            onChange={(row, col, v) =>
              setCells((s) => ({ ...s, [row]: { ...s[row], [col]: v } }))
            }
          />
        </Block>
      )}
      <Block
        flat
        title="바뀐 내역"
        description={
          many ? `최근 것부터 · 모두 ${CHANGES_TOTAL}줄` : "최근 것부터"
        }
      >
        {state === "loading" ? (
          <Skeleton lines={4} />
        ) : empty ? (
          <Alert tone="info" title="아직 바꾼 적이 없습니다" />
        ) : (
          <>
            <DataTable
              label="바뀐 내역"
              variant="flush"
              columns={CHANGE_COLS}
              rows={many ? CHANGES_20 : CHANGES}
              minWidth={640}
            />
            {many ? (
              <Pagination
                page={1}
                size={20}
                total={CHANGES_TOTAL}
                label="바뀐 내역 쪽"
                hrefFor={(p) => `?state=many&page=${p}`}
              />
            ) : null}
          </>
        )}
      </Block>
      {changed && !viewer ? (
        <StickyBar
          position="sticky"
          changed={changed}
          notice={
            state === "rejected" ? (
              <Alert
                tone="danger"
                title="저장하지 못했습니다"
                description="빨간 칸을 고친 뒤 다시 저장하세요."
              />
            ) : undefined
          }
        >
          <Button variant="secondary">되돌리기</Button>
          <Button>저장</Button>
        </StickyBar>
      ) : null}
    </Stack>
  )
}

function TargetsTab({ state }: { state: ViewState }) {
  const viewer = state === "forbidden"
  const empty = state === "empty"
  const cols: Column<Target>[] = [
    { id: "month", label: "달", cell: (r) => r.month, isNowrap: true },
    {
      id: "brand",
      label: "브랜드",
      cell: (r) =>
        state === "long" && r.id === "1" ? <Cut>{LONG.brand}</Cut> : r.brand,
      isRowHeader: true,
    },
    { id: "sales", label: "매출 목표", cell: (r) => r.sales, isNumeric: true },
    { id: "ad", label: "광고비 목표", cell: (r) => r.ad, isNumeric: true },
    {
      id: "roas",
      label: "광고 대비 매출 목표",
      cell: (r) => r.roas,
      isNumeric: true,
    },
    {
      id: "actual",
      label: "매출 실적",
      cell: (r) => r.progressText,
      isNumeric: true,
    },
    {
      id: "progress",
      label: "매출 진도",
      cell: (r) =>
        r.progress === null ? (
          "아직 시작 전"
        ) : (
          <Meter
            label={`${r.month} ${r.brand} 매출 진도`}
            hideLabel
            value={r.progress}
            valueLabel={`${r.progress}%`}
          />
        ),
      width: "10rem",
    },
  ]
  return (
    <Stack gap="section">
      <Block
        flat
        title="넣은 목표"
        description="브랜드 × 달 · 진도는 지난 달과 이번 달만"
      >
        {state === "loading" ? (
          <Skeleton lines={4} />
        ) : state === "error" ? (
          <RetryBlock title="목표를 불러오지 못했습니다" />
        ) : empty ? (
          <Alert
            tone="info"
            title="아직 넣은 목표가 없습니다"
            description="아래에서 브랜드 · 달마다 매출 · 광고비 · 광고 대비 매출 목표를 넣으면 통합 매출 지표 칸에 진도가 보입니다."
          />
        ) : (
          <DataTable
            label="넣은 목표"
            variant="flush"
            columns={cols}
            rows={TARGETS}
            minWidth={880}
          />
        )}
      </Block>
      <Block
        flat
        title="목표 넣기"
        description="같은 브랜드 · 달에 다시 넣으면 바꿉니다. 칸을 비우면 그 목표를 지웁니다."
      >
        <FormFrame
          notice={
            state === "rejected" ? (
              <Alert
                tone="danger"
                title="저장하지 못했습니다"
                description="매출 목표는 0보다 큰 정수로 넣으세요."
              />
            ) : state === "success" ? (
              <Alert
                tone="success"
                title="저장했습니다. 2027-01부터 적용합니다."
                live="status"
              />
            ) : undefined
          }
          actions={
            <ButtonGroup align="end">
              <Button type="submit" isDisabled={viewer}>
                목표 저장
              </Button>
            </ButtonGroup>
          }
        >
          <Select
            label="브랜드"
            options={BRANDS}
            defaultValue="a1"
            width="half"
            isDisabled={viewer}
          />
          <Select
            label="달"
            options={MONTHS}
            defaultValue="2027-01"
            width="half"
            isDisabled={viewer}
          />
          <AmountInput
            label="매출 목표"
            unit="원"
            defaultValue={120000000}
            width="half"
            isDisabled={viewer}
            {...(state === "rejected"
              ? { isInvalid: true, errorMessage: "0보다 큰 정수로 넣으세요." }
              : {})}
          />
          <AmountInput
            label="광고비 목표"
            unit="원"
            defaultValue={24000000}
            width="half"
            isDisabled={viewer}
          />
          <AmountInput
            label="광고 대비 매출 목표"
            description="매출 ÷ 광고비 · 소수 둘째 자리까지"
            maxFractionDigits={2}
            defaultValue={5}
            width="quarter"
            isDisabled={viewer}
          />
          <Meter
            label="2027-01 매출 진도"
            value={0}
            valueLabel="아직 시작 전 — 달이 시작되면 실적을 견줍니다"
          />
        </FormFrame>
      </Block>
    </Stack>
  )
}

export function CostsScreen({
  state,
  tab = "commission",
}: {
  state: ViewState
  tab?: CostsTab
}) {
  const viewer = state === "forbidden"
  return (
    <OverviewPage
      width="full"
      header={{
        title: "비용 · 목표",
        description:
          "넣은 비용으로 공헌이익 · 순이익 · 손익분기를 계산하고, 목표로 진도를 봅니다.",
      }}
      notice={
        viewer ? (
          <ViewerNotice what="비용 · 목표 넣기와 바꾸기" />
        ) : state === "success" && tab !== "targets" ? (
          <Alert
            tone="success"
            title="저장했습니다. 2026-12-20부터 적용합니다."
            description="모의몰 P 판매 수수료율 10.5% → 10%. 그 앞 기간 숫자는 바뀌지 않습니다."
          />
        ) : undefined
      }
    >
      <Block
        flat
        title="손익분기 광고 대비 매출"
        description="광고 대비 매출이 이 값보다 낮으면 광고비를 쓴 만큼 손해입니다(매출 ÷ 공헌이익)."
      >
        {state === "loading" ? (
          <Skeleton lines={2} />
        ) : state === "empty" ? (
          <Alert tone="info" title="원가율 · 수수료율을 넣으면 계산합니다" />
        ) : (
          <DataTable
            label="손익분기 광고 대비 매출"
            variant="flush"
            columns={[
              {
                id: "brand",
                label: "브랜드",
                cell: (r) => r.brand,
                isRowHeader: true,
              },
              {
                id: "margin",
                label: "공헌이익률",
                cell: (r) => r.margin,
                isNumeric: true,
              },
              {
                id: "roas",
                label: "손익분기 광고 대비 매출",
                cell: (r) => r.roas,
                isNumeric: true,
              },
            ]}
            rows={BREAKEVEN.map((b) => ({ ...b, id: b.brand }))}
            minWidth={480}
          />
        )}
      </Block>
      <Tabs
        label="비용 · 목표 종류"
        variant="underline"
        defaultSelectedKey={tab}
        items={[
          ...(["commission", "cogs", "shipping"] as const).map((k) => ({
            id: k,
            label: COST_KIND[k].tab,
            content: <CostTab kind={k} state={state} />,
          })),
          {
            id: "targets",
            label: "목표",
            content: <TargetsTab state={state} />,
          },
        ]}
      />
    </OverviewPage>
  )
}
