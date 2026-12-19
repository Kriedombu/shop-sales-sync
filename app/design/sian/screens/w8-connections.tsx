"use client"

// W8 시안 — 연결 쪽: SC-6.1 연결 추가(곳 고르기 → 자격 증명 · 시험) · SC-6.3 기록 탭 · SC-6.4 설정 탭 · SC-6.5 파일 올리기 · SC-6.6 손 입력
// 셸 안의 입력은 FormPage(FocusPage는 셸 밖 — kui templates.md) · 단계 표시는 본문 맨 위(W8-9 1안 — 가로 단계 셋)
// 상태는 명세 「SC-6 · SC-8 · … 상태」 표: 거절 = 시험 연결 실패(E38) · 파일 줄이 틀림(E36) · 성공 = 「다시 연결했습니다」 · 「N줄을 넣었습니다」 …
import { useState } from "react"
import {
  Alert,
  Button,
  ButtonLink,
  ConfirmDialog,
  DataTable,
  DetailList,
  EditableTable,
  EmptyState,
  ErrorSummary,
  Field,
  FileField,
  FilterBar,
  FilterPick,
  FormPage,
  FormSection,
  LinkCard,
  LinkTiles,
  Pagination,
  PasswordField,
  QuantityField,
  SearchField,
  SectionHead,
  SegmentedControl,
  Select,
  Stack,
  StatusBadge,
  Stepper,
  TextLink,
  type Column,
} from "kriedombu-ui"
import { LONG, RUNS, RUNS_20, RUNS_TOTAL, type State } from "../data"
import type { ViewState } from "../states"
import {
  MANUAL_ROWS,
  SOURCE_KIND_NAME,
  SOURCES,
  UPLOAD_ERRORS,
  UPLOAD_HEADERS,
  UPLOAD_PREVIEW,
  UPLOAD_PREVIEW_OK,
  type SourceKind,
} from "../w8-data"
import {
  Cut,
  NotApplicable,
  RetryBlock,
  STATE_FIT,
  StateBadge,
  ViewerNotice,
} from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }
type StepState = "done" | "now" | "error" | "todo"

const ADD_STEPS = (now: number, error = false) =>
  ["곳 고르기", "자격 증명 · 시험", "저장"].map((label, i) => ({
    id: String(i),
    label,
    state: (i < now
      ? "done"
      : i === now
        ? error
          ? "error"
          : "now"
        : "todo") as StepState,
  }))

const VIEWER_ADD = <ViewerNotice what="연결 추가 · 파일 올리기 · 손 입력" />

/** SC-6.1 ① 곳 고르기 — 검색 · 갈래 알약 · 곳 타일 격자(연결됨 N) */
export function AddSian({ base, state: s }: Props) {
  const [kind, setKind] = useState<string | null>("all")
  const list =
    s === "empty"
      ? []
      : SOURCES.filter((x) => kind === "all" || x.kind === kind)
  return (
    <FormPage
      layout="one"
      width="wide"
      header={{ title: "연결 추가", description: "어디서 가져올지 고르세요" }}
      notice={
        s === "forbidden" ? (
          VIEWER_ADD
        ) : s === "success" ? (
          <NotApplicable
            state={s}
            reason="곳을 고르면 다음 단계로 넘어갑니다. 끝났다는 알림은 저장 뒤 연결 상세에 보입니다."
          />
        ) : s === "rejected" ? (
          <NotApplicable
            state={s}
            reason="고르기만 하는 단계라 거절이 없습니다. 거절(시험 연결 실패)은 다음 단계에 보입니다."
          />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "곳 목록을 불러오는 중" } }
        : {})}
    >
      <Stepper label="연결 추가 단계" steps={ADD_STEPS(0)} />
      {s === "error" ? (
        <RetryBlock title="곳 목록을 불러오지 못했습니다" />
      ) : (
        <Stack gap="card">
          <SearchField label="곳 찾기" placeholder="곳 이름" />
          <SegmentedControl
            label="갈래"
            options={[
              { value: "all", label: "전체" },
              ...(Object.keys(SOURCE_KIND_NAME) as SourceKind[]).map((k) => ({
                value: k,
                label: SOURCE_KIND_NAME[k],
              })),
            ]}
            value={kind}
            onChange={setKind}
          />
          {list.length === 0 ? (
            <EmptyState
              variant="line"
              title="찾는 곳이 없습니다 — 이름을 바꿔 찾거나 「파일로 넣는 곳」을 고르세요"
            />
          ) : (
            <LinkTiles aria-label="곳">
              {(s === "many"
                ? [
                    ...list,
                    ...list.map((x) => ({
                      ...x,
                      id: `${x.id}2`,
                      name: `${x.name} 둘째`,
                    })),
                  ]
                : list
              ).map((x) => (
                <LinkCard
                  key={x.id}
                  layout="tile"
                  href={`${base}/connections/new/credentials`}
                  title={s === "long" && x.id === "p" ? LONG.channel : x.name}
                  description={
                    x.connected ? `${x.note} · 연결됨 ${x.connected}` : x.note
                  }
                  eyebrow={SOURCE_KIND_NAME[x.kind]}
                />
              ))}
            </LinkTiles>
          )}
        </Stack>
      )}
    </FormPage>
  )
}

/** SC-6.1 ② 자격 증명 · 시험 — 두 열(오른쪽 도움말) · 「시험 연결」 결과 줄 · 시험이 맞아야 저장 */
export function CredentialsSian({ base, state: s }: Props) {
  const bad = s === "rejected"
  const ok = s === "success"
  return (
    <form
      aria-label="연결 추가 — 자격 증명"
      method="post"
      onSubmit={(e) => e.preventDefault()}
    >
      <FormPage
        header={{
          title: s === "long" ? LONG.channel : "모의몰 P 연결",
          description: "판매 채널 · 주문 · 상품 · 정산을 받습니다",
        }}
        primaryAction={{
          label: "저장",
          type: "submit",
          ...(ok ? {} : { isDisabled: true }),
        }}
        secondaryActions={[{ label: "뒤로", href: `${base}/connections/new` }]}
        notice={
          s === "forbidden" ? (
            VIEWER_ADD
          ) : s === "error" ? (
            <Alert
              tone="danger"
              title="저장하지 못했습니다"
              description="잠시 뒤 다시 시도하세요. 넣은 값은 그대로 있습니다."
            />
          ) : s === "empty" || s === "many" ? (
            <NotApplicable
              state={s}
              reason="자격 증명 칸은 곳마다 정해져 있습니다. 아래는 기본 화면입니다."
            />
          ) : undefined
        }
        aside={
          <Stack gap="item">
            <SectionHead title="어디서 찾나요" level={2} />
            <DetailList
              items={[
                {
                  label: "클라이언트 ID",
                  value: "모의몰 P 판매자 센터 → 앱 관리 → 앱 정보",
                },
                {
                  label: "클라이언트 비밀",
                  value:
                    "같은 화면 「비밀 다시 만들기」 — 만들면 앞 비밀은 못 씁니다",
                },
                { label: "권한", value: "주문 · 상품 읽기만 켜면 됩니다" },
              ]}
            />
            <TextLink href={`${base}/connections`}>
              모의몰 P 연결 안내 전체
            </TextLink>
          </Stack>
        }
        {...(s === "loading"
          ? { loading: { label: "연결 양식을 불러오는 중" } }
          : {})}
      >
        <Stepper label="연결 추가 단계" steps={ADD_STEPS(1, bad)} />
        <FormSection title="연결 이름 · 브랜드">
          <Field
            label="연결 이름"
            defaultValue="모의몰 P · 브랜드 A2"
            isRequired
          />
          <Select
            label="브랜드"
            options={[
              { value: "a1", label: "브랜드 A1" },
              { value: "a2", label: "브랜드 A2" },
            ]}
            defaultValue="a2"
          />
        </FormSection>
        <FormSection
          title="자격 증명"
          description="저장하면 암호화해 두고 끝 4자만 보입니다"
        >
          <Field label="클라이언트 ID" defaultValue="mp-app-30418" isRequired />
          <PasswordField
            label="클라이언트 비밀"
            autoComplete="new-password"
            defaultValue="sk_mock_7f2c"
            isRequired
            {...(bad
              ? {
                  isInvalid: true,
                  errorMessage:
                    "자격이 틀립니다 — 모의몰 P가 401로 거절했습니다. 비밀을 다시 만들었다면 새 값을 넣으세요",
                }
              : {})}
          />
          <span>
            <Button variant="outline" isPending={s === "many"}>
              시험 연결
            </Button>
          </span>
          {ok ? (
            <Alert
              tone="success"
              title="맞습니다 — 연결할 수 있습니다"
              description="첫 주문 100건을 읽었습니다(12월 18일 17:58까지)."
            />
          ) : bad ? null : (
            <small>저장하기 전에 시험 연결이 맞아야 합니다</small>
          )}
        </FormSection>
      </FormPage>
    </form>
  )
}

type UploadErr = (typeof UPLOAD_ERRORS)[number]
type Preview = (typeof UPLOAD_PREVIEW)[number]
type Head = (typeof UPLOAD_HEADERS)[number]

/** SC-6.5 파일 올리기 — 가로 단계 셋 · 끌어 놓기 · 머리 확인(W8-12 1안) · 미리 보기 · 틀린 줄(E36 · E37) */
export function UploadSian({ base, table, state: s }: Props) {
  const bad = s === "rejected"
  const done = s === "success"
  const headCols: Column<Head>[] = [
    {
      id: "source",
      label: "파일 머리",
      cell: (r) => r.source,
      isRowHeader: true,
    },
    { id: "target", label: "넣을 칸", cell: (r) => r.target },
    {
      id: "ok",
      label: "맞음",
      cell: (r) =>
        r.ok ? (
          <StatusBadge tone="success">맞음</StatusBadge>
        ) : (
          <StatusBadge tone="warning">넣지 않음</StatusBadge>
        ),
      isNowrap: true,
    },
  ]
  const prevCols: Column<Preview>[] = [
    {
      id: "line",
      label: "줄",
      cell: (r) => r.line,
      isNumeric: true,
      isRowHeader: true,
    },
    { id: "date", label: "날짜", cell: (r) => r.date, isNowrap: true },
    { id: "key", label: "매장", cell: (r) => r.key },
    { id: "amount", label: "매출액", cell: (r) => r.amount, isNumeric: true },
    { id: "orders", label: "주문수", cell: (r) => r.orders, isNumeric: true },
  ]
  const errCols: Column<UploadErr>[] = [
    {
      id: "line",
      label: "파일 줄",
      cell: (r) => r.line,
      isNumeric: true,
      isRowHeader: true,
    },
    { id: "column", label: "칸", cell: (r) => r.column },
    { id: "reason", label: "까닭", cell: (r) => r.reason },
  ]
  return (
    <form
      aria-label="파일 올리기"
      method="post"
      onSubmit={(e) => e.preventDefault()}
    >
      <FormPage
        layout="one"
        width="wide"
        header={{
          title:
            s === "long"
              ? `파일 올리기 — ${LONG.connection}`
              : "파일 올리기 — 오프라인 매장(매출)",
          description: "CSV(UTF-8) · 엑셀 첫 시트 · 900KB · 2,000줄까지",
        }}
        primaryAction={{
          label: done ? "연결로 돌아가기" : "넣기",
          type: "submit",
          ...(bad ? { isDisabled: true } : {}),
        }}
        secondaryActions={[{ label: "뒤로", href: `${base}/connections` }]}
        notice={
          s === "forbidden" ? (
            VIEWER_ADD
          ) : done ? (
            <Alert
              tone="success"
              title="3줄을 넣었습니다(이미 넣은 줄 1건)"
              description="같은 날짜 · 매장 줄은 새 값으로 고쳐 썼습니다. 통합 매출에 바로 보입니다."
            />
          ) : s === "error" ? (
            <Alert
              tone="danger"
              title="넣지 못했습니다"
              description="서버에 닿지 못했습니다. 파일은 그대로 있으니 다시 누르세요."
            />
          ) : undefined
        }
        {...(s === "loading" ? { loading: { label: "파일을 읽는 중" } } : {})}
      >
        <Stepper
          label="파일 올리기 단계"
          steps={[
            { id: "a", label: "파일 고르기", state: "done" },
            {
              id: "b",
              label: "머리 확인 · 미리 보기",
              state: done ? "done" : bad ? "error" : "now",
            },
            { id: "c", label: "결과", state: done ? "now" : "todo" },
          ]}
        />
        <FileField
          label="파일"
          description="끌어 놓거나 고르세요 · 견본 파일의 머리(날짜 · 매장 · 매출액 · 주문수) 그대로"
          accept=".csv,.xlsx"
          maxSize={900 * 1024}
          acceptsDrop
          {...(s === "empty"
            ? {}
            : {
                current: {
                  name:
                    s === "long"
                      ? "오프라인-매장-12월-둘째주-성수-판교-합본-정산-전-수정본-최종.csv"
                      : "매장-12월-둘째주.csv",
                  size: 12_288,
                },
              })}
        />
        <TextLink href={`${base}/connections`}>
          견본 파일 내려받기(CSV)
        </TextLink>
        {s === "empty" ? (
          <EmptyState
            variant="line"
            title="아직 넣은 줄이 없습니다 — 파일을 고르면 머리와 첫 다섯 줄을 보여 줍니다"
          />
        ) : (
          <>
            <SectionHead
              title="머리 확인"
              level={2}
              description="정한 머리 이름과 맞는지 봅니다"
            />
            <DataTable
              label="머리 확인"
              variant={table}
              columns={headCols}
              rows={UPLOAD_HEADERS.map((h) => ({ ...h, id: h.source }))}
              minWidth={480}
            />
            <SectionHead
              title="미리 보기"
              level={2}
              description={
                s === "many" ? "첫 다섯 줄 · 전체 1,984줄" : "첫 다섯 줄"
              }
            />
            <DataTable
              label="미리 보기"
              variant={table}
              columns={prevCols}
              rows={(bad ? UPLOAD_PREVIEW : UPLOAD_PREVIEW_OK).map((r) => ({
                ...r,
                id: String(r.line),
              }))}
              minWidth={560}
            />
            {bad ? (
              <Stack gap="item">
                <ErrorSummary
                  title="틀린 줄 2개 — 고친 뒤 다시 올리세요"
                  items={UPLOAD_ERRORS.map((e) => ({
                    key: `l${e.line}`,
                    label: `${e.line}줄 ${e.column}`,
                    message: e.reason,
                    href: `#l${e.line}`,
                  }))}
                />
                <DataTable
                  label="틀린 줄"
                  variant={table}
                  columns={errCols}
                  rows={UPLOAD_ERRORS.map((e) => ({
                    ...e,
                    id: String(e.line),
                  }))}
                  minWidth={480}
                />
                <small>
                  전체 6줄 · 넣을 줄 3 · 틀린 줄 2 · 머리 줄 1 — 틀린 줄이
                  있으면 넣지 않습니다(한 파일은 모두 넣거나 하나도 넣지 않음)
                </small>
              </Stack>
            ) : (
              <Alert
                tone="info"
                title={
                  s === "many"
                    ? "넣을 줄 1,984 · 틀린 줄 0"
                    : "넣을 줄 5 · 틀린 줄 0"
                }
                description="같은 날짜 · 매장 줄이 이미 있으면 새 값으로 고쳐 씁니다."
              />
            )}
          </>
        )}
      </FormPage>
    </form>
  )
}

/** SC-6.6 손 입력 — 줄 넣는 표(SC-7 비용 편집 표와 같은 꼴) · 줄 더하기 · 틀린 칸은 그 칸 아래 */
export function ManualSian({ base, state: s }: Props) {
  const [rows, setRows] = useState(MANUAL_ROWS)
  const bad = s === "rejected"
  return (
    <form
      aria-label="손 입력"
      method="post"
      onSubmit={(e) => e.preventDefault()}
    >
      <FormPage
        layout="one"
        width="wide"
        header={{
          title:
            s === "long"
              ? `손 입력 — ${LONG.connection}`
              : "손 입력 — 행사 · 팝업(매출)",
          description:
            "줄마다 날짜 · 줄 키 · 금액 · 주문 수 · 같은 날짜 · 줄 키는 고쳐 씁니다",
        }}
        primaryAction={{ label: "넣기", type: "submit" }}
        secondaryActions={[{ label: "뒤로", href: `${base}/connections` }]}
        notice={
          s === "forbidden" ? (
            VIEWER_ADD
          ) : s === "success" ? (
            <Alert
              tone="success"
              title="2줄을 넣었습니다(이미 넣은 줄 0건)"
              description="통합 매출에 바로 보입니다."
            />
          ) : s === "error" ? (
            <Alert
              tone="danger"
              title="넣지 못했습니다"
              description="잠시 뒤 다시 시도하세요. 적은 줄은 그대로 있습니다."
            />
          ) : bad ? (
            <ErrorSummary
              title="틀린 칸 1개"
              items={[
                {
                  key: "r2-amount",
                  label: "2줄 금액",
                  message: "숫자만 적으세요(쉼표는 괜찮음)",
                  href: "#r2",
                },
              ]}
            />
          ) : undefined
        }
        {...(s === "loading"
          ? { loading: { label: "손 입력 표를 불러오는 중" } }
          : {})}
      >
        <EditableTable
          label="넣을 줄"
          columns={[
            { id: "date", label: "날짜(YYYY-MM-DD)", kind: "text" },
            { id: "key", label: "줄 키(행사 이름)", kind: "text" },
            { id: "amount", label: "금액(원)", kind: "number" },
            { id: "orders", label: "주문 수", kind: "number" },
          ]}
          rows={(s === "empty"
            ? []
            : s === "many"
              ? [...rows, ...rows.map((r) => ({ ...r, id: `${r.id}b` }))]
              : rows
          ).map((r) => ({
            id: r.id,
            name: `${r.id.replace("r", "")}줄`,
            cells: {
              date: { value: r.date },
              key: {
                value: s === "long" && r.id === "r1" ? LONG.brand : r.key,
              },
              amount:
                bad && r.id === "r2"
                  ? {
                      value: "2백만",
                      status: "danger" as const,
                      message: "숫자만 적으세요(쉼표는 괜찮음)",
                    }
                  : { value: r.amount },
              orders: { value: r.orders },
            },
          }))}
          onChange={(id, col, v) =>
            setRows((rs) =>
              rs.map((r) => (r.id === id ? { ...r, [col]: v } : r)),
            )
          }
          empty={
            <EmptyState
              variant="line"
              title="아직 넣은 줄이 없습니다 — 「줄 더하기」로 시작하세요"
            />
          }
        />
        <span>
          <Button variant="outline">줄 더하기</Button>
        </span>
      </FormPage>
    </form>
  )
}

type Run = Omit<(typeof RUNS)[number], "state"> & { state: State }

/** SC-6.3 기록 탭 — 거르기(상태 · 계기) → 표(시작 · 상태 둘째 열 — W8-10 1안 · 실패는 까닭 한 줄 + 사건 줄) → 20줄씩 */
export function ConnHistory({ base, table, state: s }: Props) {
  const many = s === "many"
  const cols: Column<Run>[] = [
    {
      id: "started",
      label: "시작",
      cell: (r) => r.started,
      isRowHeader: true,
      isNowrap: true,
    },
    {
      id: "state",
      label: "상태",
      cell: (r) =>
        r.state === "fail" ? (
          <Stack gap="none">
            <StateBadge state={r.state} />
            <small>
              <Cut max="14rem">
                {s === "long" ? LONG.error : "인증 거절 4번"}
              </Cut>{" "}
              <TextLink href={`${base}/collect/job/events`}>사건 줄</TextLink>
            </small>
          </Stack>
        ) : (
          <StateBadge state={r.state} />
        ),
      fit: STATE_FIT,
    },
    {
      id: "trigger",
      label: "계기",
      cell: (r) => <Cut max="10rem">{r.trigger}</Cut>,
    },
    { id: "took", label: "걸린 시간", cell: (r) => r.took, isNowrap: true },
    { id: "fetched", label: "가져온", cell: (r) => r.fetched, isNumeric: true },
    { id: "inserted", label: "새로", cell: (r) => r.inserted, isNumeric: true },
  ]
  if (s === "error") return <RetryBlock title="기록을 불러오지 못했습니다" />
  return (
    <Stack gap="card">
      <FilterBar label="기록 거르기">
        <FilterPick
          label="상태"
          clearable={false}
          defaultValue="all"
          options={[
            { value: "all", label: "상태 전체" },
            { value: "fail", label: "끝내 실패" },
            { value: "partial", label: "일부만" },
            { value: "ok", label: "성공" },
          ]}
        />
        <FilterPick
          label="계기"
          clearable={false}
          defaultValue="all"
          options={[
            { value: "all", label: "계기 전체" },
            { value: "cron", label: "예약" },
            { value: "manual", label: "지금 수집" },
            { value: "recollect", label: "기간 다시 수집" },
          ]}
        />
      </FilterBar>
      <DataTable
        label="이 연결의 실행"
        variant={table}
        columns={cols}
        rows={many ? RUNS_20 : s === "empty" ? [] : RUNS}
        empty={<EmptyState variant="line" title="아직 끝난 실행이 없습니다" />}
        minWidth={680}
      />
      {many ? (
        <Pagination
          page={1}
          size={20}
          total={RUNS_TOTAL}
          hrefFor={(p) =>
            `${base}/connections/detail/history?state=many&page=${p}`
          }
          label="실행 쪽"
        />
      ) : null}
    </Stack>
  )
}

/** SC-6.4 설정 탭 — 연결 정보(가려 보인 자격 증명 · 다시 연결) → 저절로 멈춤 기준(1-10 · 저장) → 위험 구역(처음부터 다시 받기 — W8-11 1안) */
export function ConnSettings({ state: s }: Props) {
  const [resync, setResync] = useState(false)
  const viewer = s === "forbidden"
  const bad = s === "rejected"
  if (s === "error") return <RetryBlock title="설정을 불러오지 못했습니다" />
  return (
    <Stack gap="section">
      <FormSection
        title="연결 정보"
        description="자격 증명은 끝 4자만 보입니다"
      >
        <DetailList
          items={[
            { label: "클라이언트 ID", value: "mp-app-30418" },
            { label: "클라이언트 비밀", value: "•••• 7F2C(12월 1일 넣음)" },
            { label: "브랜드", value: s === "long" ? LONG.brand : "브랜드 A1" },
          ]}
        />
        <span>
          <ButtonLink
            href="#"
            variant="outline"
            {...(viewer ? { isDisabled: true } : {})}
          >
            다시 연결
          </ButtonLink>
        </span>
      </FormSection>
      <FormSection
        title="저절로 멈춤"
        description="연속으로 끝내 실패하면 이 연결을 멈추고 알립니다"
      >
        <QuantityField
          label="연속 실패 횟수"
          defaultValue={bad ? 0 : 3}
          minValue={1}
          maxValue={10}
          isDisabled={viewer}
          {...(bad
            ? { isInvalid: true, errorMessage: "1번에서 10번 사이로 정하세요" }
            : {})}
        />
        <span>
          <Button
            variant="primary"
            isDisabled={viewer}
            isPending={s === "many"}
          >
            저장
          </Button>
        </span>
      </FormSection>
      <FormSection title="위험 구역" description="되돌리기 어려운 일입니다">
        <DetailList
          items={[
            {
              label: "처음부터 다시 받기",
              value:
                "재개 지점을 버리고 지난 90일을 다시 받습니다. 넣은 데이터는 고쳐 씁니다.",
            },
          ]}
        />
        <span>
          <Button
            variant="danger"
            isDisabled={viewer}
            onPress={() => setResync(true)}
          >
            처음부터 다시 받기
          </Button>
        </span>
      </FormSection>
      <ConfirmDialog
        isOpen={resync}
        onOpenChange={setResync}
        title="처음부터 다시 받을까요?"
        tone="primary"
        icon={null}
        action="다시 받기"
        cancel="취소"
        onConfirm={() => undefined}
      >
        지난 90일을 다시 받습니다.
      </ConfirmDialog>
    </Stack>
  )
}
