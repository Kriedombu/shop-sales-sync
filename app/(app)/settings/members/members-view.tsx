"use client"

// SC-9 멤버 · 역할(docs/spec/screens.md SC-9 · W7 시안 app/design/sian/screens/members.tsx — 판정 D-022 · D-023)
// 제목 줄 + 「초대」 → (조회자 문구 · 결과) → 이름 검색 · 역할 거르기 → 멤버 표(⋯ 역할 바꾸기 · 빼기) → 대기 중 초대(⋯ 새 링크 · 거두기)
// 초대는 창(이름 → 역할 기본 조회자). 만든 링크는 화면에만 보이고 복사(데모는 메일을 보내지 않음)
// 상태 견본: /layout-preview/settings/members?state=
import { useState, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  ConfirmDialog,
  CopyButton,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  FilterPick,
  FormDialog,
  ListPage,
  Pagination,
  RowMenu,
  SearchField,
  Select,
  Skeleton,
  Stack,
  Truncate,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  INVITE_NAME_MAX,
  MEMBERS_PAGE,
  type MemberRole,
} from "@/lib/settings/rules"
import type {
  InviteView,
  MembersViewData,
  MemberView,
} from "@/lib/settings/view"
import {
  inviteMember,
  removeMember,
  renewInvite,
  revokeInvite,
  setMemberRole,
} from "@/app/(app)/client-actions"
import { Retry, Section, ViewerNotice } from "../parts"

const C = COPY.screens.members
const NONE = COPY.screens.settings.none
const ROLE_OPTIONS = [
  { value: "viewer", label: C.roles.viewer },
  { value: "admin", label: C.roles.admin },
]

type Ask =
  | { kind: "remove"; who: MemberView }
  | { kind: "revoke"; who: InviteView }
  | null

/** 주소 — 지금 거르기를 지키고 바꿀 것만 */
function hrefOf(
  path: string,
  data: MembersViewData,
  patch: Partial<{ q: string; role: MemberRole | null; page: number }>,
) {
  const p = new URLSearchParams()
  const q = patch.q ?? data.q
  const role = patch.role === undefined ? data.roleFilter : patch.role
  const page = patch.page ?? 1
  if (q) p.set("q", q)
  if (role) p.set("role", role)
  if (page > 1) p.set("page", String(page))
  const s = p.toString()
  return s ? `${path}?${s}` : path
}

function LinkNotice({ title, url }: { title: string; url: string }) {
  return (
    <Alert tone="success" title={title} description={C.link.help} live="status">
      <Stack gap="item">
        <code>{url}</code>
        <CopyButton
          value={url}
          label={C.link.copy}
          accessibleLabel={C.link.copyLabel}
          size="sm"
        />
      </Stack>
    </Alert>
  )
}

/** 견본(상태 견본 /layout-preview)만 — 거절 · 성공 · 초대 창을 처음부터 그린다. 거절 · 성공의 대상은 첫 초대 멤버 */
export type MembersSeed = "rejected" | "success" | "invite"

export function MembersView({
  data,
  tenantName,
  path = "/settings/members",
  seed,
}: {
  data: MembersViewData
  tenantName: string
  /** 거르기 · 쪽 주소의 앞(상태 견본은 견본 주소) */
  path?: string
  seed?: MembersSeed
}) {
  const router = useRouter()
  const viewer = data.role === "viewer"
  const [open, setOpen] = useState(seed === "invite")
  const [name, setName] = useState("")
  const [role, setRole] = useState<MemberRole>("viewer")
  const [nameError, setNameError] = useState<string | null>(null)
  const invites = data.invites.ok ? data.invites.data : []
  const seedWho = data.members.ok
    ? data.members.data.rows.find((r) => r.kind === "invited")
    : undefined
  const [notice, setNotice] = useState<ReactNode>(() =>
    seed === "rejected" && seedWho ? (
      <Alert
        tone="danger"
        title={C.failed}
        description={C.lastAdminHelp(seedWho.name)}
      />
    ) : seed === "success" && invites[0] ? (
      <LinkNotice
        title={C.link.made(invites[0].name, C.roles[invites[0].role])}
        url={`https://example.invalid/invite/a.${"x".repeat(43)}`}
      />
    ) : null,
  )
  const [blocked, setBlocked] = useState<string | null>(
    seed === "rejected" ? (seedWho?.id ?? null) : null,
  )
  const [ask, setAsk] = useState<Ask>(null)
  const [, startWork] = useTransition()

  const failNotice = (message: string, description?: string) =>
    setNotice(
      <Alert
        tone="danger"
        title={C.failed}
        description={description ?? message}
        live="alert"
      />,
    )

  function changeRole(m: MemberView) {
    const to: MemberRole = m.role === "admin" ? "viewer" : "admin"
    setNotice(null)
    setBlocked(null)
    startWork(async () => {
      const r = await setMemberRole({ operatorId: m.id, role: to })
      if (r.ok) {
        setNotice(
          <Alert
            tone="success"
            title={C.changedRole(m.name, C.roles[to])}
            live="status"
          />,
        )
        router.refresh()
        return
      }
      if (r.code === "CONFLICT") setBlocked(m.id)
      failNotice(
        r.message,
        r.code === "CONFLICT" && r.message === COPY.error.lastAdmin
          ? C.lastAdminHelp(m.name)
          : undefined,
      )
    })
  }

  async function remove(m: MemberView) {
    setNotice(null)
    setBlocked(null)
    const r = await removeMember({ operatorId: m.id })
    if (r.ok) {
      setNotice(
        <Alert tone="success" title={C.removed(m.name)} live="status" />,
      )
      router.refresh()
      return
    }
    if (r.code === "CONFLICT") setBlocked(m.id)
    failNotice(
      r.message,
      r.message === COPY.error.lastAdmin ? C.lastAdminHelp(m.name) : undefined,
    )
  }

  function renew(i: InviteView) {
    setNotice(null)
    startWork(async () => {
      const r = await renewInvite({ inviteId: i.id })
      if (r.ok) {
        setNotice(
          <LinkNotice title={C.link.renewed(i.name)} url={r.data.url} />,
        )
        router.refresh()
        return
      }
      failNotice(r.message)
    })
  }

  async function revoke(i: InviteView) {
    setNotice(null)
    const r = await revokeInvite({ inviteId: i.id })
    if (r.ok) {
      setNotice(
        <Alert
          tone="success"
          title={C.pending.revoked(i.name)}
          live="status"
        />,
      )
      router.refresh()
      return
    }
    failNotice(r.message)
  }

  async function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const n = name.trim()
    if (n === "") {
      setNameError(C.dialog.nameRequired)
      throw new Error("invalid")
    }
    setNameError(null)
    const r = await inviteMember({ name: n, role })
    if (!r.ok) throw new Error(r.message)
    setNotice(
      <LinkNotice title={C.link.made(n, C.roles[role])} url={r.data.url} />,
    )
    setName("")
    setRole("viewer")
    router.refresh()
  }

  const cols: Column<MemberView>[] = [
    {
      id: "name",
      label: C.cols.name,
      cell: (r) => (
        <Stack gap="item">
          <Truncate maxWidth="20rem">{r.name}</Truncate>
          {r.kind === "demo" ? <small>{C.demoNote}</small> : null}
          {blocked === r.id ? <small>{COPY.error.lastAdmin}</small> : null}
        </Stack>
      ),
      isRowHeader: true,
    },
    {
      id: "role",
      label: C.cols.role,
      cell: (r) => C.roles[r.role],
      isNowrap: true,
    },
    {
      id: "kind",
      label: C.cols.kind,
      cell: (r) => C.kinds[r.kind],
      isNowrap: true,
    },
    {
      id: "seen",
      label: C.cols.seen,
      cell: (r) => r.seen ?? C.never,
      isNowrap: true,
    },
    {
      id: "menu",
      label: "",
      srLabel: C.cols.actions,
      pin: "end",
      cell: (r) => (
        <RowMenu
          label={r.name}
          isDisabled={viewer || r.kind === "demo"}
          items={[
            { id: "role", label: r.role === "admin" ? C.toViewer : C.toAdmin },
            { id: "remove", label: C.remove, isDanger: true },
          ]}
          onAction={(id) =>
            id === "role" ? changeRole(r) : setAsk({ kind: "remove", who: r })
          }
        />
      ),
    },
  ]

  const inviteCols: Column<InviteView>[] = [
    {
      id: "name",
      label: C.pending.cols.name,
      cell: (r) => <Truncate maxWidth="20rem">{r.name}</Truncate>,
      isRowHeader: true,
    },
    {
      id: "role",
      label: C.pending.cols.role,
      cell: (r) => C.roles[r.role],
      isNowrap: true,
    },
    { id: "by", label: C.pending.cols.by, cell: (r) => r.by },
    {
      id: "until",
      label: C.pending.cols.until,
      cell: (r) => (r.expired ? C.pending.expired : C.pending.until(r.until)),
      isNowrap: true,
    },
    {
      id: "menu",
      label: "",
      srLabel: C.cols.actions,
      pin: "end",
      cell: (r) => (
        <RowMenu
          label={r.name}
          isDisabled={viewer}
          items={[
            { id: "renew", label: C.pending.renew },
            { id: "revoke", label: C.pending.revoke, isDanger: true },
          ]}
          onAction={(id) =>
            id === "renew" ? renew(r) : setAsk({ kind: "revoke", who: r })
          }
        />
      ),
    },
  ]

  const m = data.members
  return (
    <ListPage
      width="full"
      header={{
        title: C.title,
        description:
          data.total === null
            ? tenantName
            : C.description(tenantName, data.total, invites.length),
      }}
      {...(viewer
        ? {
            secondaryActions: [
              { label: C.invite, onPress: () => undefined, isDisabled: true },
            ],
          }
        : { primaryAction: { label: C.invite, onPress: () => setOpen(true) } })}
      notice={
        viewer ? <ViewerNotice what={C.viewerWhat} /> : (notice ?? undefined)
      }
    >
      <FilterBar label={C.filterLabel}>
        <SearchField
          label={C.search}
          placeholder={C.search}
          value={data.q}
          onSearch={(q) => router.push(hrefOf(path, data, { q }))}
        />
        <FilterPick
          label={C.role}
          clearable={false}
          value={data.roleFilter ?? "all"}
          options={[
            { value: "all", label: C.roleAll },
            ...ROLE_OPTIONS.slice().reverse(),
          ]}
          onChange={(v) =>
            router.push(
              hrefOf(path, data, {
                role: v === "admin" || v === "viewer" ? v : null,
              }),
            )
          }
        />
      </FilterBar>
      {!m.ok ? (
        <Retry title={C.error} />
      ) : (
        <>
          <DataTable
            label={C.title}
            variant="flush"
            columns={cols}
            rows={m.data.rows}
            minWidth={720}
            empty={<EmptyState variant="line" title={C.noMatch} />}
          />
          {m.data.total > MEMBERS_PAGE ? (
            <Pagination
              page={data.page}
              size={MEMBERS_PAGE}
              total={m.data.total}
              label={C.pages}
              unit={COPY.unit.person}
              hrefFor={(page) => hrefOf(path, data, { page })}
            />
          ) : null}
        </>
      )}
      <Section title={C.pending.title} description={C.pending.description}>
        {!data.invites.ok ? (
          <Retry title={C.error} />
        ) : (
          <DataTable
            label={C.pending.title}
            variant="flush"
            columns={inviteCols}
            rows={invites}
            minWidth={640}
            empty={<EmptyState variant="line" title={C.pending.empty} />}
          />
        )}
      </Section>
      <FormDialog
        isOpen={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setNameError(null)
        }}
        title={C.dialog.title}
        submitLabel={C.dialog.submit}
        pendingLabel={C.dialog.pending}
        cancel={C.dialog.cancel}
        isDirty={name.trim() !== ""}
        onSubmit={invite}
      >
        <Field
          label={C.dialog.name}
          description={C.dialog.nameHelp}
          maxLength={INVITE_NAME_MAX}
          isRequired
          value={name}
          onChange={setName}
          isInvalid={nameError !== null}
          errorMessage={nameError ?? undefined}
        />
        <Select
          label={C.dialog.role}
          options={ROLE_OPTIONS}
          value={role}
          onChange={(v) => setRole(v === "admin" ? "admin" : "viewer")}
        />
      </FormDialog>
      <ConfirmDialog
        isOpen={ask !== null}
        onOpenChange={(o) => {
          if (!o) setAsk(null)
        }}
        tone="danger"
        title={
          ask?.kind === "remove"
            ? C.removeTitle(ask.who.name)
            : ask?.kind === "revoke"
              ? C.pending.revokeTitle(ask.who.name)
              : NONE
        }
        notes={ask?.kind === "revoke" ? C.pending.revokeNotes : C.removeNotes}
        action={
          ask?.kind === "revoke" ? C.pending.revokeAction : C.removeAction
        }
        cancel={C.dialog.cancel}
        onConfirm={async () => {
          if (ask?.kind === "remove") await remove(ask.who)
          else if (ask?.kind === "revoke") await revoke(ask.who)
        }}
      />
    </ListPage>
  )
}

/** 로딩 — 칸 모양 자리(ListPage loading이 본문을 숨긴 채 그린다 — kui v0.12.0부터 본문 inert) */
export function MembersLoading() {
  return (
    <ListPage
      width="full"
      header={{ title: C.title }}
      loading={{ label: C.loading }}
    >
      <Skeleton lines={6} />
    </ListPage>
  )
}
