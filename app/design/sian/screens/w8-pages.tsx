"use client"

// W8 시안 — 셸 안 쪽 넷: SC-4.1 사건 줄 · SC-5 사고 스위치 · SC-8.1 알림함 · SC-8 알림 · 보고 설정
// 구조는 와이어프레임 W8, 모양은 시안 B(평면 · 빽빽) · 팔레트 2. 상태는 명세 「SC-6 · SC-8 · 알림함 · 사건 줄 페이지 · 모의 수신함 상태」 · SC-5 상태
import { useState } from "react"
import {
  Alert,
  Button,
  CheckboxGroup,
  ConfirmDialog,
  CopyButton,
  DataTable,
  DetailList,
  DetailPage,
  EmptyState,
  Field,
  FilterBar,
  FilterPick,
  FormPage,
  FormSection,
  List,
  ListPage,
  ListRow,
  Pagination,
  QuantityField,
  Select,
  Skeleton,
  Stack,
  StatusBadge,
  Switch,
  type Column,
} from "kriedombu-ui"
import { JOB, LONG } from "../data"
import type { ViewState } from "../states"
import {
  EVENTS,
  EVENTS_50,
  EVENTS_TOTAL,
  FAULTS,
  NOTES,
  NOTES_TOTAL,
  type JobEvent,
} from "../w8-data"
import { Cut, NotApplicable, NotFoundBlock, RetryBlock } from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }

/** SC-4.1 사건 줄 전체 페이지 — 작업 하나의 모든 사건(W8-7 1안 — 시간 막대 없음) */
export function EventsSian({ base, table, state: s }: Props) {
  const rows = s === "empty" ? [] : s === "many" ? EVENTS_50 : EVENTS
  const cols: Column<JobEvent>[] = [
    {
      id: "at",
      label: "시각",
      cell: (r) => r.at,
      isRowHeader: true,
      isNowrap: true,
    },
    {
      id: "kind",
      label: "종류",
      cell: (r) => <StatusBadge tone={r.tone}>{r.kind}</StatusBadge>,
      isNowrap: true,
    },
    {
      id: "page",
      label: "페이지",
      cell: (r) => r.page ?? "—",
      isNumeric: true,
    },
    {
      id: "message",
      label: "내용",
      cell: (r) =>
        s === "long" && r.id === "e6" ? <span>{LONG.error}</span> : r.message,
    },
    {
      id: "recovered",
      label: "복구",
      cell: (r) => (r.recovered ? `${r.recovered} 복구` : ""),
      isNowrap: true,
    },
  ]
  if (s === "rejected")
    return (
      <DetailPage width="full" header={{ title: "사건 줄" }}>
        <NotFoundBlock what="작업" />
      </DetailPage>
    )
  return (
    <DetailPage
      width="full"
      header={{
        title: "사건 줄",
        meta: `${s === "long" ? LONG.runId : JOB.title} · 사건 ${s === "many" ? EVENTS_TOTAL : rows.length}개`,
      }}
      secondaryActions={[{ label: "요청 ID 복사", onPress: () => undefined }]}
      notice={
        s === "success" ? (
          <NotApplicable
            state={s}
            reason="사건 줄은 보기만 하는 쪽이라 끝났다고 알릴 동작이 없습니다."
          />
        ) : s === "forbidden" ? (
          <NotApplicable
            state={s}
            reason="사건 줄은 조회자도 봅니다(명세). 아래는 조회자에게 보이는 그대로입니다."
          />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "사건 줄을 불러오는 중" } }
        : {})}
    >
      {s === "error" ? (
        <RetryBlock title="사건 줄을 불러오지 못했습니다" />
      ) : (
        <Stack gap="card">
          <FilterBar label="사건 거르기">
            <FilterPick
              label="종류"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "종류 전체" },
                { value: "fail", label: "실패 · 거절" },
                { value: "retry", label: "다시 시도" },
                { value: "page", label: "페이지 받음" },
              ]}
            />
          </FilterBar>
          <DataTable
            label="사건"
            variant={table}
            columns={cols}
            rows={s === "loading" ? [] : rows}
            isLoading={s === "loading"}
            skeletonRows={6}
            empty={
              <EmptyState
                variant="line"
                title="아직 일어난 일이 없습니다 — 기다리는 작업입니다"
              />
            }
            minWidth={720}
          />
          {s === "many" ? (
            <Pagination
              page={1}
              size={50}
              total={EVENTS_TOTAL}
              hrefFor={(p) => `${base}/collect/job/events?state=many&page=${p}`}
              label="사건 쪽"
            />
          ) : null}
        </Stack>
      )}
    </DetailPage>
  )
}

type Fault = (typeof FAULTS)[number]

/** SC-5 사고 스위치 — 곳 × 사고 표 · 켜진 칸 남은 시간 · 「모두 끄기」(W8-8 1안 — 표 위 왼쪽 빨강) */
export function FaultsSian({ table, state: s }: Props) {
  const [confirm, setConfirm] = useState(false)
  const viewer = s === "forbidden"
  const cols: Column<Fault>[] = [
    {
      id: "source",
      label: "곳",
      cell: (r) =>
        s === "long" && r.id === "f1" ? (
          <Cut max="14rem">{LONG.channel}</Cut>
        ) : (
          r.source
        ),
      isRowHeader: true,
    },
    { id: "fault", label: "사고", cell: (r) => r.fault },
    {
      id: "on",
      label: "스위치",
      cell: (r) => (
        <Switch
          aria-label={`${r.source} — ${r.fault}`}
          defaultSelected={s === "success" && r.id === "f2" ? true : r.on}
        >
          {r.on
            ? `켜짐 · ${r.left}`
            : s === "success" && r.id === "f2"
              ? "켜짐 · 30분 남음"
              : "꺼짐"}
        </Switch>
      ),
      isNowrap: true,
    },
  ]
  if (viewer)
    return (
      <ListPage width="full" header={{ title: "사고 스위치" }}>
        <Alert
          tone="info"
          title="관리자만 볼 수 있습니다"
          description="사고 스위치는 모의 서버에 일부러 문제를 일으키는 시험 도구입니다. 관리자에게 부탁하세요."
        />
      </ListPage>
    )
  return (
    <ListPage
      width="full"
      header={{
        title: "사고 스위치",
        description:
          "모의 서버에 일부러 문제를 일으켜 수집이 어떻게 버티는지 봅니다 · 켜면 30분 뒤 저절로 꺼집니다",
      }}
      notice={
        s === "success" ? (
          <Alert
            tone="success"
            title="켰습니다. 30분 뒤 저절로 꺼집니다."
            description="모의몰 P — 인증을 거절함(401)"
          />
        ) : s === "rejected" ? (
          <NotApplicable
            state={s}
            reason="세션이 끝나면 로그인 화면으로 갑니다(돌아올 주소를 붙임). 아래는 기본 화면입니다."
          />
        ) : s === "empty" ? (
          <NotApplicable
            state={s}
            reason="곳 × 사고 표는 늘 있습니다(명세 SC-5 빈 상태 없음)."
          />
        ) : s === "loading" ? undefined : (
          <Alert
            tone="warning"
            title="사고 스위치 2개가 켜져 있습니다"
            description="모든 화면 위에 같은 띠가 보입니다. 다 끄면 사라집니다."
          />
        )
      }
      {...(s === "loading"
        ? { loading: { label: "사고 스위치를 불러오는 중" } }
        : {})}
    >
      {s === "error" ? (
        <RetryBlock title="스위치 상태를 불러오지 못했습니다" />
      ) : (
        <Stack gap="card">
          <span>
            <Button variant="danger" onPress={() => setConfirm(true)}>
              모두 끄기
            </Button>
          </span>
          <DataTable
            label="곳 × 사고 스위치"
            variant={table}
            columns={cols}
            rows={
              s === "loading"
                ? []
                : s === "many"
                  ? [
                      ...FAULTS,
                      ...FAULTS.map((f) => ({
                        ...f,
                        id: `${f.id}x`,
                        source: `${f.source} 둘째`,
                      })),
                    ]
                  : FAULTS
            }
            isLoading={s === "loading"}
            skeletonRows={6}
            minWidth={480}
          />
          <ConfirmDialog
            isOpen={confirm}
            onOpenChange={setConfirm}
            title="켜진 사고 스위치를 모두 끌까요?"
            tone="danger"
            action="모두 끄기"
            cancel="취소"
            onConfirm={() => undefined}
          >
            켜진 스위치 2개를 바로 끕니다. 진행 중인 수집은 다음 요청부터 정상
            응답을 받습니다.
          </ConfirmDialog>
        </Stack>
      )}
    </ListPage>
  )
}

/** SC-8.1 알림함 — 옆 메뉴 「알림」 항목으로 오는 쪽(W8-1 1안 · 머리말 종은 kui 자리 없음 — 협업 K-5) */
export function AlertsSian({ base, state: s }: Props) {
  const rows =
    s === "many"
      ? [...NOTES, ...NOTES, ...NOTES].map((n, i) => ({
          ...n,
          id: `${n.id}-${i}`,
        }))
      : NOTES
  return (
    <ListPage
      width="page"
      header={{
        title: "알림",
        description: "안 읽은 알림 3개 · 최근 50개까지",
      }}
      {...(s === "empty" || s === "loading"
        ? {}
        : {
            primaryAction: {
              label: "모두 읽음으로 표시",
              onPress: () => undefined,
            },
          })}
      notice={
        s === "success" ? (
          <Alert
            tone="success"
            title="모두 읽음으로 표시했습니다"
            description="내 알림만 바뀝니다. 다른 멤버의 읽음은 그대로입니다."
          />
        ) : s === "forbidden" ? (
          <Alert
            tone="info"
            title="조회자도 알림을 봅니다"
            description="읽음 표시는 내 것만 바뀝니다."
          />
        ) : s === "rejected" ? (
          <NotApplicable
            state={s}
            reason="세션이 끝나면 로그인 화면으로 갑니다. 아래는 기본 화면입니다."
          />
        ) : undefined
      }
      {...(s === "loading" ? { loading: { label: "알림을 불러오는 중" } } : {})}
    >
      {s === "error" ? (
        <RetryBlock title="알림을 불러오지 못했습니다" />
      ) : s === "loading" ? (
        <Skeleton lines={6} />
      ) : (
        <Stack gap="card">
          <FilterBar label="알림 거르기">
            <FilterPick
              label="종류"
              clearable={false}
              defaultValue="all"
              options={[
                { value: "all", label: "종류 전체" },
                { value: "unread", label: "안 읽음" },
                { value: "fail", label: "실패 · 멈춤" },
                { value: "anomaly", label: "이상 감지" },
                { value: "report", label: "정기 보고" },
              ]}
            />
          </FilterBar>
          <List
            label="알림"
            variant="flush"
            empty={<EmptyState variant="line" title="새 알림이 없습니다" />}
          >
            {(s === "empty" ? [] : rows).map((n) => (
              <ListRow
                key={n.id}
                href={`${base}/collect`}
                title={
                  s === "long" && n.id.startsWith("n1")
                    ? `${n.kind} — ${LONG.connection} — 인증이 4번 거절되어 멈췄습니다. 연결 화면에서 다시 연결한 뒤 다시 돌리세요`
                    : n.title
                }
                badge={
                  <StatusBadge tone={n.tone ?? "neutral"}>{n.kind}</StatusBadge>
                }
                meta={n.at}
                isUnread={s !== "success" && n.unread}
              />
            ))}
          </List>
          {s === "many" ? (
            <Button variant="outline">더 보기(최근 50개 중 15개 보임)</Button>
          ) : null}
          <small>{`보관: 최근 ${NOTES_TOTAL}개 중 50개까지`}</small>
        </Stack>
      )}
    </ListPage>
  )
}

/** SC-8 알림 · 보고 설정(한 열) — 받는 곳(W8-13 1안 — 그 자리 펼침) · 정기 보고 · 이상 감지(W8-14 1안 — 문장 꼴) · 끝내 실패 알림 */
export function NotifySian({ state: s }: Props) {
  if (s === "forbidden")
    return (
      <FormPage layout="one" header={{ title: "알림 · 보고" }}>
        <Alert
          tone="info"
          title="관리자만 볼 수 있습니다"
          description="알림 받을 곳과 기준은 관리자가 정합니다. 알림함은 조회자도 봅니다."
        />
      </FormPage>
    )
  const bad = s === "rejected"
  return (
    <form
      aria-label="알림 · 보고 설정"
      method="post"
      onSubmit={(e) => e.preventDefault()}
    >
      <FormPage
        layout="one"
        header={{
          title: "알림 · 보고",
          description: "알림 종류마다 켜고 끄고, 받을 곳을 정합니다",
        }}
        primaryAction={{ label: "저장", type: "submit" }}
        notice={
          s === "success" ? (
            <Alert
              tone="success"
              title="저장했습니다"
              description="다음 수집이 끝날 때부터 이 기준으로 알립니다."
            />
          ) : s === "error" ? (
            <Alert
              tone="danger"
              title="저장하지 못했습니다"
              description="잠시 뒤 다시 시도하세요. 넣은 값은 그대로 있습니다."
            />
          ) : s === "empty" ? (
            <NotApplicable
              state={s}
              reason="설정 쪽은 늘 기본값이 있습니다. 웹훅 없음은 아래 「받는 곳」에 보입니다."
            />
          ) : undefined
        }
        {...(s === "loading"
          ? { loading: { label: "알림 설정을 불러오는 중" } }
          : {})}
      >
        <FormSection
          title="받는 곳"
          description="앱 안 알림함은 늘 켜져 있습니다"
        >
          <Switch
            defaultSelected={s !== "empty"}
            description={
              s === "empty"
                ? "모의 수신함을 만들면 웹훅을 볼 수 있습니다"
                : "켜짐 — 끝날 때마다 보냅니다"
            }
          >
            웹훅
          </Switch>
          {s === "empty" ? (
            <Button variant="outline">모의 수신함 만들기</Button>
          ) : (
            <Stack gap="item">
              <Field
                label="웹훅 주소"
                defaultValue={
                  s === "long"
                    ? "https://mock.example/inbox/a.9f2c7e1b4d8a4c0e9b7f2a1d6c3e8b5f0a7d2c9e4b1f6a3d8c5e0b7f2a9d4c1e6b"
                    : "https://mock.example/inbox/a.9f2c7e1b4d8a"
                }
                {...(bad
                  ? {
                      isInvalid: true,
                      errorMessage:
                        "https 주소만 받습니다 — 내부 주소(127.0.0.1 · 사설망)는 보낼 수 없습니다",
                    }
                  : {})}
              />
              <span>
                <CopyButton
                  value="https://mock.example/inbox/a.9f2c7e1b4d8a"
                  label="주소 복사"
                />
                <Button variant="ghost">수신함 열기</Button>
              </span>
              {s === "base" || s === "many" ? (
                <Alert
                  tone="warning"
                  title="보내지 못한 알림 2건 — 다음 수집 때 다시 보냅니다"
                  description="5번 넘게 못 보내면 그 알림은 버립니다."
                />
              ) : null}
            </Stack>
          )}
        </FormSection>
        <FormSection title="끝내 실패 · 저절로 멈춤">
          <Switch
            defaultSelected
            description="작업이 끝내 실패하거나 연결이 저절로 멈추면 바로 알립니다"
          >
            실패 알림
          </Switch>
        </FormSection>
        <FormSection title="정기 보고">
          <CheckboxGroup
            label="보낼 보고"
            options={[
              { value: "daily", label: "어제 보고 — 매일 09:00" },
              { value: "weekly", label: "지난주 보고 — 월요일 09:00" },
            ]}
            defaultValue={["daily", "weekly"]}
          />
        </FormSection>
        <FormSection title="이상 감지" description="한 줄로 기준을 정합니다">
          <Switch defaultSelected>이상 감지</Switch>
          <Stack gap="item">
            <Select
              label="지표"
              options={[
                { value: "sales", label: "매출" },
                { value: "ad", label: "광고비" },
                { value: "orders", label: "주문 수" },
              ]}
              defaultValue="sales"
              width="fit"
            />
            <QuantityField
              label="앞 7일 평균보다 몇 % 넘게 바뀌면"
              showLabel
              defaultValue={bad ? 0 : 30}
              minValue={5}
              maxValue={90}
              step={5}
              {...(bad
                ? {
                    isInvalid: true,
                    errorMessage: "5%에서 90% 사이로 정하세요",
                  }
                : {})}
            />
          </Stack>
          <DetailList
            items={[
              {
                label: "지금 기준",
                value:
                  "매출이 앞 7일 평균보다 30% 넘게 바뀌면 알림 · 하루 한 번(06시 수집 뒤)",
              },
            ]}
          />
        </FormSection>
        {s === "many" ? (
          <NotApplicable
            state={s}
            reason="설정 칸 수는 정해져 있습니다. 「많음」은 알림함(최근 50개)에서 봅니다."
          />
        ) : null}
      </FormPage>
    </form>
  )
}
