"use client"
// SC-6.1 연결 추가 — W8 시안 AddSian(FormPage one · wide · 단계 표시 맨 위 W8-9 1안 · 검색 · 갈래 · 곳 타일)
// ② API 곳: 그 곳의 연결된 브랜드 표(상태 · 반영 기준 · 다시 연결) — 같은 곳을 두 번 연결하지 않음(명세 SC-6)
// ② 파일로 넣는 곳: 이름 · 브랜드 → 만들기 → 그 연결 상세(?done=added). 칸 오류는 칸 아래 · 이미 있음은 머리 아래
// 조회자: 고르기 · 보기는 되고 만들기 · 다시 연결은 비활성 + 「관리자만 할 수 있습니다」
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FormPage,
  FormSection,
  LinkCard,
  LinkTiles,
  SearchField,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonGroup,
  Stack,
  Stepper,
  TextLink,
  Truncate,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { SourceKind } from "@/lib/data/connections-query"
import { addFile } from "../actions"
import type { ConnView } from "../conn-view"
import { CONN_STATE_FIT, ConnBadge } from "../connections-view"

const C = COPY.screens.connections
const A = C.addFlow

export type SourceTile = {
  code: string
  name: string
  kind: SourceKind
  transport: "api" | "file"
  connected: number
}

export type AddProps = {
  viewer: boolean
  /** 상태 견본(layout-preview) — 파일 곳 만들기의 처음 오류 · 이름 */
  initial?: {
    name?: string
    /** null이면 브랜드를 고르지 않은 상태 */
    brand?: string | null
    err?: { name?: string; brand?: string; form?: string }
  }
  tiles: SourceTile[] | { error: true }
  pick:
    | null
    | { unknown: true }
    | { error: true }
    | { api: SourceTile; rows: ConnView[] }
    | { file: SourceTile; brands: { id: string; name: string }[] }
}

type StepState = "done" | "now" | "error" | "todo"
const steps = (
  now: number,
  file: boolean,
  error = false,
): { id: string; label: string; state: StepState; href?: string }[] =>
  [A.steps.pick, file ? A.steps.info : A.steps.cred, A.steps.save].map(
    (label, i) => ({
      id: String(i),
      label,
      state: i < now ? "done" : i === now ? (error ? "error" : "now") : "todo",
      ...(i < now && i === 0 ? { href: "/connections/new" } : {}),
    }),
  )

type Group = SourceKind | "file"
const GROUPS: readonly Group[] = ["sales", "ad", "settlement", "bank", "file"]
const groupOf = (t: SourceTile): Group =>
  t.transport === "file" ? "file" : t.kind
const groupName = (g: Group) => C.kind[g]
/** 은행 통장은 은행 고르기 → 인증 → 계좌 · 기간 흐름(SC-6.7 · 시안 W13 BankPickSian) */
const tileHref = (t: SourceTile) =>
  t.kind === "bank"
    ? "/connections/new/bank"
    : `/connections/new?source=${t.code}`

const viewerNotice = (
  <Alert
    tone="info"
    title={C.viewer.title}
    description={C.viewer.description(C.viewerList)}
  />
)

export function AddView({ viewer, tiles, pick, initial }: AddProps) {
  if (pick === null) return <PickStep viewer={viewer} tiles={tiles} />
  if ("unknown" in pick || "error" in pick)
    return (
      <FormPage
        layout="one"
        width="wide"
        header={{ title: A.title }}
        secondaryActions={[{ label: A.back, href: "/connections/new" }]}
      >
        {"unknown" in pick ? (
          <EmptyState
            variant="card"
            title={A.unknown}
            description={A.unknownHelp}
            level={2}
            actions={<ButtonLink href="/connections/new">{A.back}</ButtonLink>}
          />
        ) : (
          <PickError />
        )}
      </FormPage>
    )
  if ("api" in pick) return <ApiStep viewer={viewer} {...pick} />
  return <FileStep viewer={viewer} {...pick} initial={initial} />
}

function PickError() {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={A.error}
      description={COPY.screens.settings.errorHelp}
      onRetry={() => router.refresh()}
      live
    />
  )
}

/** ① 곳 고르기 */
function PickStep({
  viewer,
  tiles,
}: {
  viewer: boolean
  tiles: AddProps["tiles"]
}) {
  const [q, setQ] = useState("")
  const [group, setGroup] = useState<string | null>("all")
  const list =
    "error" in tiles
      ? []
      : tiles.filter(
          (t) =>
            (group === "all" || groupOf(t) === group) &&
            t.name.toLowerCase().includes(q.trim().toLowerCase()),
        )
  return (
    <FormPage
      layout="one"
      width="wide"
      header={{ title: A.title, description: A.description }}
      notice={viewer ? viewerNotice : undefined}
    >
      <Stepper label={A.steps.label} steps={steps(0, false)} />
      {"error" in tiles ? (
        <PickError />
      ) : (
        <Stack gap="card">
          <SearchField
            label={A.search}
            placeholder={A.searchPlaceholder}
            value={q}
            isInstant
            onSearch={(v) => setQ(v)}
          />
          <SegmentedControl
            label={A.group}
            options={[
              { value: "all", label: A.all },
              ...GROUPS.map((g) => ({
                value: g,
                label: groupName(g),
              })),
            ]}
            value={group}
            onChange={setGroup}
          />
          {list.length === 0 ? (
            <EmptyState variant="line" title={A.none} />
          ) : (
            <LinkTiles aria-label={A.tiles}>
              {list.map((t) => (
                <LinkCard
                  key={t.code}
                  layout="tile"
                  href={tileHref(t)}
                  title={t.name}
                  description={A.connected(A.notes[t.code] ?? "", t.connected)}
                  eyebrow={groupName(groupOf(t))}
                />
              ))}
            </LinkTiles>
          )}
        </Stack>
      )}
    </FormPage>
  )
}

/** ② API 곳 — 연결된 브랜드(같은 곳을 두 번 연결하지 않음) */
function ApiStep({
  viewer,
  api,
  rows,
}: {
  viewer: boolean
  api: SourceTile
  rows: ConnView[]
}) {
  const cols: Column<ConnView>[] = [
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
    {
      id: "state",
      label: C.cols.state,
      cell: (r) => <ConnBadge state={r.state} auto={r.auto} />,
      fit: CONN_STATE_FIT,
    },
    {
      id: "reflected",
      label: C.cols.reflected,
      cell: (r) => r.reflected,
      isNowrap: true,
    },
    {
      id: "go",
      label: C.detail.reconnect,
      cell: (r) =>
        viewer ? (
          <Button variant="outline" size="sm" isDisabled>
            {C.detail.reconnect}
          </Button>
        ) : (
          <ButtonLink
            href={`/connections/${r.id}/reconnect`}
            variant="outline"
            size="sm"
          >
            {C.detail.reconnect}
          </ButtonLink>
        ),
      isNowrap: true,
    },
  ]
  return (
    <FormPage
      layout="one"
      width="wide"
      header={{ title: A.api.title(api.name), description: A.api.description }}
      secondaryActions={[{ label: A.back, href: "/connections/new" }]}
      notice={viewer ? viewerNotice : undefined}
    >
      <Stepper label={A.steps.label} steps={steps(1, false)} />
      {rows.length === 0 ? (
        <EmptyState variant="line" title={A.api.none} />
      ) : (
        <DataTable
          label={A.api.list}
          variant="flush"
          columns={cols}
          rows={rows}
          minWidth={640}
        />
      )}
    </FormPage>
  )
}

type FileErr = { name?: string; brand?: string; form?: string }

/** ② 파일로 넣는 곳 — 이름 · 브랜드 → 만들기 */
function FileStep({
  viewer,
  file,
  brands,
  initial,
}: {
  viewer: boolean
  file: SourceTile
  brands: { id: string; name: string }[]
  initial?: AddProps["initial"]
}) {
  const router = useRouter()
  const [name, setName] = useState(initial?.name ?? "")
  const [brand, setBrand] = useState<string | null>(
    initial?.brand !== undefined ? initial.brand : (brands[0]?.id ?? null),
  )
  const [err, setErr] = useState<FileErr>(initial?.err ?? {})
  const [pending, start] = useTransition()
  // 파일로 넣는 곳은 매출 · 광고비 둘뿐
  const fileKind = file.kind === "ad" ? "ad" : "sales"
  const kindName = A.file.kinds[fileKind]

  const submit = () =>
    start(async () => {
      const r = await addFile({ brand, kind: fileKind, name: name.trim() })
      if (r.ok) {
        router.push(`/connections/${r.data.accountId}?done=added`)
        return
      }
      if (r.code === "UNAUTHENTICATED")
        router.push("/login?next=/connections/new")
      const errors = (r as { errors?: { field: string; code: string }[] })
        .errors
      if (r.code === "INVALID" && errors?.length) {
        const e: FileErr = {}
        for (const f of errors) {
          if (f.field === "name")
            e.name = f.code === "range" ? A.file.tooLong : A.file.required
          if (f.field === "brand") e.brand = A.file.brandUnknown
        }
        setErr(e)
        return
      }
      setErr({ form: r.message })
    })

  return (
    <form
      aria-label={A.file.title(kindName)}
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        if (!viewer) submit()
      }}
    >
      <FormPage
        header={{
          title: A.file.title(kindName),
          description: A.file.description,
        }}
        {...(viewer
          ? {}
          : {
              primaryAction: {
                label: A.file.submit,
                type: "submit" as const,
                isPending: pending,
              },
            })}
        secondaryActions={[{ label: A.back, href: "/connections/new" }]}
        notice={
          viewer ? (
            viewerNotice
          ) : err.form ? (
            <Alert
              tone="danger"
              title={A.file.error}
              description={err.form}
              live="alert"
            />
          ) : undefined
        }
      >
        <Stepper
          label={A.steps.label}
          steps={steps(1, true, Boolean(err.name || err.brand || err.form))}
        />
        <FormSection title={A.file.section}>
          <Field
            label={A.file.name}
            placeholder={A.file.namePlaceholder}
            value={name}
            onChange={(v) => {
              setName(v)
              setErr((e) => ({ ...e, name: undefined, form: undefined }))
            }}
            isRequired
            isDisabled={viewer}
            maxLength={30}
            {...(err.name ? { isInvalid: true, errorMessage: err.name } : {})}
          />
          <Select
            label={A.file.brand}
            options={brands.map((b) => ({ value: b.id, label: b.name }))}
            value={brand}
            onChange={(v) => {
              setBrand(v)
              setErr((e) => ({ ...e, brand: undefined, form: undefined }))
            }}
            isRequired
            isDisabled={viewer}
            {...(err.brand ? { isInvalid: true, errorMessage: err.brand } : {})}
          />
        </FormSection>
      </FormPage>
    </form>
  )
}

/** 불러오는 중(loading.tsx) — 머리 · 뼈대(SkeletonGroup — 처음 까닭인 kui 제약 8 · 9는 v0.12.0에서 고쳐짐 · 꼴은 판정 J-35) */
export function AddLoading() {
  return (
    <FormPage layout="one" width="wide" header={{ title: A.title }}>
      <SkeletonGroup label={A.loading}>
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton lines={6} />
        </Stack>
      </SkeletonGroup>
    </FormPage>
  )
}
