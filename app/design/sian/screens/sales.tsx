"use client"

// 시안 SC-2 통합 매출 — 구조는 와이어프레임(app/design/wire/page.tsx · D-015) 그대로:
// 제목 줄 + 오른쪽 동작 → 기간 · 비교 · 거르기 한 줄(판정 W2-1 — 제목 아래) → 경고 띠 → 지표 칸 여덟(링크 꼴 4 + 4)
// → 추이 그래프 | 수집 상태 → 채널별 · 매체별 · 상품별 · 일 · 주 · 월 표(REQ-22 묶음 단위) → 기준 각주
// 부품 모양은 영역별 부품 레퍼런스 추천(docs/시안-대장.md) — 기간 입력 한 칸(P1-2) · 경고 띠 제목 + 본문 + 행동(P2-2) · 지표 칸 제목/값/증감(P3-1)
// kriedombu-ui 한계: AreaChart는 한 줄이라 비교 기간을 겹쳐 그리지 못한다(REQ-17) → 비교 값은 지표 칸 증감과 그래프 요약 글로만
// 상태 8종(?state=): 빈 · 로딩(칸 모양 자리 — StatTiles에 로딩 꼴이 없어 상자로 근사) · 성공(해당 없음) · 거절(세션 만료 → 로그인)
// · 오류(채널별 칸만 다시 시도) · 권한 없음(조회자 띠) · 많음(31일 · A2) · 긴 문자열(A4 — 표 칸은 한 줄로 자름)
import {
  Alert,
  AreaChart,
  BulletList,
  ButtonLink,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  FilterPick,
  OverviewPage,
  SegmentedControl,
  Skeleton,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  TextLink,
  type Column,
} from "kriedombu-ui"
import {
  CHANNELS,
  DAY_ROWS,
  DAY_ROWS_31,
  DAYS,
  DAYS_31,
  KPIS,
  LONG,
  MEDIA,
  PERIOD,
  PERIOD_31,
  PRODUCTS,
} from "../data"
import type { ViewState } from "../states"
import {
  Block,
  Cut,
  NotApplicable,
  PeriodFilterBar,
  RetryBlock,
  STATE_FIT,
  StateBadge,
  ViewerNotice,
} from "./parts"

type Ch = (typeof CHANNELS)[number]
type Md = (typeof MEDIA)[number]
type Pr = (typeof PRODUCTS)[number]
type Dy = (typeof DAY_ROWS)[number]

const CH_COLS: Column<Ch>[] = [
  {
    id: "name",
    label: "채널",
    cell: (r) => <Cut>{r.name}</Cut>,
    isRowHeader: true,
  },
  { id: "sales", label: "매출", cell: (r) => r.sales, isNumeric: true },
  { id: "orders", label: "주문 수", cell: (r) => r.orders, isNumeric: true },
  { id: "spend", label: "광고비", cell: (r) => r.spend, isNumeric: true },
  { id: "roas", label: "광고 대비 매출", cell: (r) => r.roas, isNumeric: true },
  { id: "asOf", label: "반영 기준", cell: (r) => r.asOf, isNowrap: true },
  {
    id: "state",
    label: "상태",
    cell: (r) => <StateBadge state={r.state} />,
    fit: STATE_FIT,
  },
]
const MD_COLS: Column<Md>[] = [
  {
    id: "name",
    label: "매체",
    cell: (r) => <Cut>{r.name}</Cut>,
    isRowHeader: true,
  },
  {
    id: "spend",
    label: "광고비",
    cell: (r) =>
      r.provisional ? (
        <>
          {r.spend} <StatusBadge tone="info">잠정</StatusBadge>
        </>
      ) : (
        r.spend
      ),
    isNumeric: true,
  },
  { id: "imp", label: "노출", cell: (r) => r.imp, isNumeric: true },
  { id: "clicks", label: "클릭", cell: (r) => r.clicks, isNumeric: true },
  {
    id: "reported",
    label: "매체 보고 광고 대비 매출",
    cell: (r) => r.reported,
    isNumeric: true,
  },
  {
    id: "state",
    label: "상태",
    cell: (r) => <StateBadge state={r.state} />,
    fit: STATE_FIT,
  },
]
const PR_COLS: Column<Pr>[] = [
  {
    id: "name",
    label: "상품",
    cell: (r) => <Cut>{r.name}</Cut>,
    isRowHeader: true,
  },
  { id: "sales", label: "매출", cell: (r) => r.sales, isNumeric: true },
  { id: "qty", label: "수량", cell: (r) => r.qty, isNumeric: true },
  { id: "share", label: "비중", cell: (r) => r.share, isNumeric: true },
]
const DY_COLS: Column<Dy>[] = [
  { id: "day", label: "날짜", cell: (r) => r.day, isRowHeader: true },
  { id: "sales", label: "매출", cell: (r) => r.sales, isNumeric: true },
  {
    id: "spend",
    label: "광고비",
    cell: (r) =>
      r.provisional ? (
        <>
          {r.spend} <StatusBadge tone="info">잠정</StatusBadge>
        </>
      ) : (
        r.spend
      ),
    isNumeric: true,
  },
  { id: "roas", label: "광고 대비 매출", cell: (r) => r.roas, isNumeric: true },
]

export default function SalesScreen({
  base,
  table,
  state,
  done,
}: {
  base: string
  table: "card" | "flush"
  state: ViewState
  /** W8 창 · 서랍의 성공 — 창이 닫힌 뒤 이 쪽 위에 보일 알림(없으면 이 쪽의 성공) */
  done?: { title: string; description: string }
}) {
  const collect = `${base}/collect`
  const many = state === "many"
  const long = state === "long"

  // 거절 — 세션 만료. 실제 화면은 로그인으로 보내며 돌아올 주소를 붙인다(명세)
  if (state === "rejected")
    return (
      <ErrorState
        variant="page"
        inShell
        code={401}
        title="세션이 끝났습니다"
        description="다시 로그인하면 이 화면으로 돌아옵니다. 고른 기간과 브랜드는 그대로입니다."
        actions={
          <ButtonLink href={`/login?next=${encodeURIComponent(base)}`}>
            로그인
          </ButtonLink>
        }
        focusTitle
      />
    )

  const days = many ? DAYS_31 : DAYS
  const dayRows = many ? DAY_ROWS_31 : DAY_ROWS
  const channels = long
    ? CHANNELS.map((c, i) => (i === 0 ? { ...c, name: LONG.channel } : c))
    : CHANNELS
  const description = many
    ? "11월 17일 - 12월 17일(31일) · 브랜드 전체 · 반영 기준 12월 18일 06:15"
    : `12월 11일 - 17일(7일) · ${long ? LONG.brand : "브랜드 전체"} · 반영 기준 12월 18일 06:15`

  const warning = (
    <Alert
      tone="warning"
      title="끝내 실패 1건 · 확인 필요 2건"
      description={
        long
          ? `모의몰 L · ${LONG.brand}는 12월 15일 뒤로 수집되지 않았습니다. 그 날 뒤 매출이 빠져 있을 수 있습니다.`
          : "모의몰 L · 브랜드 A2는 12월 15일 뒤로 수집되지 않았습니다. 그 날 뒤 매출이 빠져 있을 수 있습니다."
      }
    />
  )
  const notice =
    state === "empty" || state === "loading" ? undefined : state ===
        "success" && done ? (
      <Alert tone="success" title={done.title} description={done.description} />
    ) : state === "success" ? (
      <NotApplicable
        state={state}
        reason="통합 매출은 보기만 하는 화면이라 끝났다고 알릴 동작이 없습니다. 아래는 기본 화면입니다."
      />
    ) : state === "forbidden" ? (
      <Stack>
        <ViewerNotice what="수집 · 연결 · 비용 · 목표를 바꾸는 것" />
        {warning}
      </Stack>
    ) : (
      warning
    )

  const filters = (
    <PeriodFilterBar
      label="기간과 거르기"
      presets={[
        { value: "yesterday", label: "어제(12.17)" },
        { value: "7d", label: "지난 7일(12.11 - 12.17)" },
        { value: "30d", label: "지난 30일(11.18 - 12.17)" },
        { value: "month", label: "이번 달(12.01 - 12.17)" },
      ]}
      defaultValue={many ? "custom" : "7d"}
      range={many ? PERIOD_31 : PERIOD}
    >
      <FilterPick
        label="비교 기간"
        clearable={false}
        defaultValue="prev"
        options={[
          {
            value: "prev",
            label: many
              ? "지난 기간(10.17 - 11.16)"
              : "지난 기간(12.04 - 12.10)",
          },
          { value: "year", label: "작년 같은 기간" },
          { value: "none", label: "비교 안 함" },
        ]}
      />
      <FilterPick
        label="브랜드"
        clearable={false}
        defaultValue={long ? "a1" : "all"}
        options={[
          { value: "all", label: "브랜드 전체" },
          { value: "a1", label: long ? LONG.brand : "브랜드 A1" },
          { value: "a2", label: "브랜드 A2" },
        ]}
      />
      <FilterPick
        label="부가세"
        clearable={false}
        defaultValue="incl"
        options={[
          { value: "incl", label: "부가세 포함" },
          { value: "excl", label: "부가세 뺌" },
        ]}
      />
    </PeriodFilterBar>
  )

  return (
    <OverviewPage
      width="full"
      header={{
        title: "통합 매출",
        description:
          state === "empty"
            ? "12월 11일 - 17일(7일) · 브랜드 전체 · 받은 데이터 없음"
            : description,
      }}
      secondaryActions={[
        { label: "내보내기", href: base },
        { label: "질문하기", href: base },
      ]}
      notice={notice}
      {...(state === "loading"
        ? { loading: { label: "통합 매출을 불러오는 중" } }
        : {})}
    >
      {state === "loading" ? (
        <>
          <Skeleton shape="line" width="60%" />
          <Skeleton shape="box" />
          <Split>
            <Block
              flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
              title="매출 추이"
            >
              <Skeleton shape="box" />
            </Block>
            <Block flat={table === "flush"} title="수집 상태">
              <Skeleton lines={5} />
            </Block>
          </Split>
          <Block flat={table === "flush"} title="채널별">
            <DataTable
              label="채널별 매출"
              variant={table}
              columns={CH_COLS}
              rows={[]}
              isLoading
              skeletonRows={4}
              minWidth={760}
            />
          </Block>
        </>
      ) : state === "empty" ? (
        <>
          {filters}
          <EmptyState
            title="아직 받은 데이터가 없습니다"
            description="수집 로그에서 지금 수집을 누르세요. 끝나면 이 화면에 숫자가 나옵니다."
            level={2}
            actions={<ButtonLink href={collect}>수집 로그로</ButtonLink>}
          />
        </>
      ) : (
        <>
          {filters}
          <StatTiles
            label="지표 — 칸을 누르면 그 지표의 표"
            tiles={KPIS.map((k) =>
              "text" in k
                ? {
                    id: k.id,
                    label: k.label,
                    value: k.text,
                    hint: k.delta,
                    href: base,
                  }
                : {
                    id: k.id,
                    label: k.label,
                    value: k.value,
                    unit: "원",
                    hint: k.delta,
                    href: base,
                  },
            )}
          />
          <Split>
            <Block
              flat={false /* 그래프 칸은 시안마다 흰 바탕 카드(D-017) */}
              title="매출 추이"
              description={
                many
                  ? "지난 기간 합 38억 4,210만 원 → 이번 41억 1,870만 원"
                  : "지난 기간 합 13억 1,920만 원 → 이번 14억 2,973만 원"
              }
            >
              <AreaChart name="매출" data={days} isInteger />
            </Block>
            <Block flat={table === "flush"} title="수집 상태">
              <DetailList
                items={[
                  { label: "마지막 성공", value: "12월 18일 18:03" },
                  {
                    label: "반영 기준",
                    value: "12월 17일까지(모의몰 O는 16일 정산)",
                  },
                  { label: "재시도 대기", value: "1건" },
                  { label: "끝내 실패", value: "1건" },
                  { label: "확인 필요", value: "2건" },
                ]}
              />
              <TextLink href={collect}>수집 로그 보기</TextLink>
            </Block>
          </Split>
          <Block flat={table === "flush"} title="채널별">
            {state === "error" ? (
              <RetryBlock title="데이터를 불러오지 못했습니다" />
            ) : (
              <DataTable
                label="채널별 매출"
                variant={table}
                columns={CH_COLS}
                rows={channels}
                minWidth={760}
              />
            )}
          </Block>
          <Block flat={table === "flush"} title="매체별">
            <DataTable
              label="매체별 광고비"
              variant={table}
              columns={MD_COLS}
              rows={MEDIA}
              minWidth={680}
            />
          </Block>
          <Block flat={table === "flush"} title="상품별">
            <DataTable
              label="상품별 매출"
              variant={table}
              columns={PR_COLS}
              rows={PRODUCTS}
              minWidth={560}
            />
          </Block>
          <Block
            flat={table === "flush"}
            title="일 · 주 · 월"
            description={
              many
                ? "31일 — 기간은 31일까지 고를 수 있습니다 · 주는 월요일 시작"
                : "주는 월요일 시작(한국 날짜)"
            }
            actions={
              <SegmentedControl
                label="묶음 단위"
                isLabelHidden
                defaultValue="day"
                options={[
                  { value: "day", label: "일" },
                  { value: "week", label: "주" },
                  { value: "month", label: "월" },
                ]}
              />
            }
          >
            <DataTable
              label="일별 매출과 광고비"
              variant={table}
              columns={DY_COLS}
              rows={dayRows}
              minWidth={480}
            />
          </Block>
          <Block flat={table === "flush"} title="기준">
            <BulletList
              items={[
                "매출은 주문 시각(한국 날짜) 기준입니다. 모의몰 O는 주문 시각을 주지 않아 정산일 기준입니다.",
                "취소 · 반품은 일어난 날이 아니라 처음 주문한 날에서 뺍니다.",
                "매체 G는 UTC 날짜로만 집계를 줘 한국 날짜와 9시간 어긋납니다. 오늘 값은 잠정입니다.",
                "간이 손익 = 매출 − 광고비. 순이익 · 공헌이익은 비용 · 목표 화면의 원가 · 수수료 · 배송비를 씁니다.",
              ]}
            />
          </Block>
        </>
      )}
    </OverviewPage>
  )
}
