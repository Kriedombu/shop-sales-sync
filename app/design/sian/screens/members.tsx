"use client"

// W7 시안 SC-9 멤버 · 역할 — 구조는 와이어프레임(app/design/wire/members · 판정 D-022) 그대로, 모양은 시안 B · 팔레트 2
// 제목 줄 + 「초대」 → (조회자 문구) → 검색 · 역할 거르기 → 멤버 표(이름 · 역할 · 종류 · 마지막 접속 · ⋯ 메뉴) → 대기 중 초대 절
// 초대는 창(이름 → 역할 기본 조회자 → 취소 · 링크 만들기). 만든 링크는 화면에 보이고 복사(데모는 메일을 보내지 않음)
// 상태 8종(?state=)은 명세 「SC-7 · SC-9 상태」 표대로 — 빈 상태는 없음(체험 계정 둘이 늘 있음)
import { useState } from "react"
import {
  Alert,
  CopyButton,
  DataTable,
  Field,
  FilterBar,
  FilterPick,
  FormDialog,
  ListPage,
  Pagination,
  RowMenu,
  SearchField,
  Select,
  Stack,
  type Column,
} from "kriedombu-ui"
import {
  INVITE_LINK,
  LONG_MEMBER,
  MEMBERS,
  MEMBERS_20,
  MEMBERS_TOTAL,
  PENDING,
  ROLE_NAME,
  type Member,
} from "../settings-data"
import type { ViewState } from "../states"
import { Block, Cut, NotApplicable, RetryBlock, ViewerNotice } from "./parts"

const ROLE_OPTIONS = [
  { value: "viewer", label: "조회자" },
  { value: "admin", label: "관리자" },
]

export function MembersScreen({
  state,
  inviteOpen = false,
}: {
  state: ViewState
  inviteOpen?: boolean
}) {
  const [open, setOpen] = useState(inviteOpen)
  const viewer = state === "forbidden"
  const many = state === "many"
  const cols: Column<Member>[] = [
    {
      id: "name",
      label: "이름",
      cell: (r) => {
        const note =
          r.kind === "demo"
            ? "체험 계정 — 여럿이 함께 써서 바꾸거나 뺄 수 없습니다"
            : state === "rejected" && r.id === "inv-1"
              ? "마지막 관리자라 조회자로 바꾸거나 뺄 수 없습니다"
              : null
        return (
          <Stack gap="item">
            <Cut max="20rem">
              {state === "long" && r.id === "inv-1" ? LONG_MEMBER : r.name}
            </Cut>
            {note ? <small>{note}</small> : null}
          </Stack>
        )
      },
      isRowHeader: true,
    },
    {
      id: "role",
      label: "역할",
      cell: (r) => ROLE_NAME[r.role],
      isNowrap: true,
    },
    {
      id: "kind",
      label: "종류",
      cell: (r) => (r.kind === "demo" ? "체험 계정" : "초대"),
      isNowrap: true,
    },
    { id: "seen", label: "마지막 접속", cell: (r) => r.seen, isNowrap: true },
    {
      id: "menu",
      label: "",
      srLabel: "동작",
      pin: "end",
      cell: (r) => (
        <RowMenu
          label={r.name}
          isDisabled={viewer || r.kind === "demo"}
          items={[
            {
              id: "role",
              label: r.role === "admin" ? "조회자로 바꾸기" : "관리자로 바꾸기",
            },
            { id: "remove", label: "멤버에서 빼기", isDanger: true },
          ]}
        />
      ),
    },
  ]
  if (state === "empty")
    return (
      <ListPage width="full" header={{ title: "멤버 · 역할" }}>
        <NotApplicable
          state={state}
          reason="체험 계정 둘(관리자 · 조회자)이 늘 있어 멤버 목록이 비지 않습니다."
        />
      </ListPage>
    )
  return (
    <ListPage
      width="full"
      header={{
        title: "멤버 · 역할",
        description: many
          ? `고객사 A · 멤버 ${MEMBERS_TOTAL}명 · 대기 중 초대 1`
          : "고객사 A · 멤버 4명 · 대기 중 초대 1",
      }}
      {...(viewer
        ? {
            secondaryActions: [
              { label: "초대", onPress: () => {}, isDisabled: true },
            ],
          }
        : { primaryAction: { label: "초대", onPress: () => setOpen(true) } })}
      notice={
        viewer ? (
          <ViewerNotice what="초대 · 역할 바꾸기 · 멤버 빼기" />
        ) : state === "success" ? (
          <Alert
            tone="success"
            title="초대 링크를 만들었습니다 — 물류 담당 문가람(조회자)"
            description="이 링크는 지금만 보입니다. 7일 안에 한 번 쓸 수 있습니다. 데모는 메일을 보내지 않으니 복사해 전하세요."
          >
            <Stack gap="item">
              <code>{INVITE_LINK}</code>
              <CopyButton
                value={INVITE_LINK}
                label="링크 복사"
                accessibleLabel="초대 링크 복사"
                size="sm"
              />
            </Stack>
          </Alert>
        ) : state === "rejected" ? (
          <Alert
            tone="danger"
            title="바꾸지 못했습니다"
            description="재무 담당 한서윤은 마지막 관리자입니다. 다른 멤버를 관리자로 바꾼 뒤 다시 하세요."
          />
        ) : undefined
      }
      {...(state === "loading"
        ? { loading: { label: "멤버를 불러오는 중" } }
        : {})}
    >
      <FilterBar label="멤버 거르기">
        <SearchField label="이름" placeholder="이름" />
        <FilterPick
          label="역할"
          clearable={false}
          defaultValue="all"
          options={[
            { value: "all", label: "역할 전체" },
            { value: "admin", label: "관리자" },
            { value: "viewer", label: "조회자" },
          ]}
        />
      </FilterBar>
      {state === "error" ? (
        <RetryBlock title="멤버를 불러오지 못했습니다" />
      ) : (
        <>
          <DataTable
            label="멤버"
            variant="flush"
            columns={cols}
            rows={state === "loading" ? [] : many ? MEMBERS_20 : MEMBERS}
            isLoading={state === "loading"}
            skeletonRows={4}
            minWidth={720}
          />
          {many ? (
            <Pagination
              page={1}
              size={20}
              total={MEMBERS_TOTAL}
              hrefFor={(p) => `?state=many&page=${p}`}
              label="멤버 쪽"
            />
          ) : null}
        </>
      )}
      <Block
        flat
        title="대기 중 초대"
        description="아직 쓰지 않은 링크입니다. 링크는 만든 때만 보이므로, 잃었으면 새 링크를 만드세요(앞 링크는 못 쓰게 됨)."
      >
        <DataTable
          label="대기 중 초대"
          variant="flush"
          columns={[
            {
              id: "name",
              label: "이름",
              cell: (r) => r.name,
              isRowHeader: true,
            },
            {
              id: "role",
              label: "역할",
              cell: (r) => ROLE_NAME[r.role],
              isNowrap: true,
            },
            { id: "by", label: "만든 사람", cell: (r) => r.by },
            {
              id: "until",
              label: "만료",
              cell: (r) => r.until,
              isNowrap: true,
            },
            {
              id: "menu",
              label: "",
              srLabel: "동작",
              pin: "end",
              cell: (r) => (
                <RowMenu
                  label={r.name}
                  isDisabled={viewer}
                  items={[
                    { id: "renew", label: "새 링크 만들기" },
                    { id: "revoke", label: "초대 거두기", isDanger: true },
                  ]}
                />
              ),
            },
          ]}
          rows={state === "loading" ? [] : PENDING}
          isLoading={state === "loading"}
          skeletonRows={1}
          minWidth={640}
        />
      </Block>
      <FormDialog
        isOpen={open}
        onOpenChange={setOpen}
        title="멤버 초대"
        submitLabel="링크 만들기"
        cancel="취소"
        onSubmit={(e) => e.preventDefault()}
      >
        <Field
          label="이름"
          description="멤버 목록에 보일 이름 · 40자까지"
          maxLength={40}
          isRequired
        />
        <Select label="역할" options={ROLE_OPTIONS} defaultValue="viewer" />
      </FormDialog>
    </ListPage>
  )
}
