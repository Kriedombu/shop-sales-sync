"use client"

// SC-5 사고 스위치 화면(docs/spec/screens.md SC-5 · 와이어프레임 W8h · 결정 L1 행 = 곳 · 열 = F01-F14)
// - 표 위 왼쪽 「모두 끄기」(빨강 · 켠 것이 없으면 비활성 — W8-8 ①) → 확인 창
// - 칸마다 스위치 · 켜짐 · 꺼짐을 글로도(색만으로 알리지 않음 — WCAG 1.4.1 · 대비 결함 K-4는 v0.12.0에서 고쳐졌으나 글은 남김) · 켠 칸은 남은 시간 · 그 곳에 없는 사고는 빈칸
// - 남은 시간은 화면에서 30초마다 · 새로 읽을 때 다시 셈(30분이 지나면 꺼짐으로) — 첫 그림은 서버 시각으로(수화 불일치 없음)
import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  BulletList,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  ListPage,
  Panel,
  Skeleton,
  SkeletonGroup,
  Stack,
  Switch,
  timeText,
  type Column,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import {
  FAULT_CATALOG,
  FAULT_SOURCES,
  FAULT_TTL_MIN,
  faultSupported,
} from "@/lib/faults/catalog.mjs"
import type { FaultOn } from "@/lib/ops/faults"
import { clearFaults, setFault } from "@/app/(app)/client-actions"

const F = COPY.screens.faults

export type FaultsData =
  { on: FaultOn[]; now: string } | { error: true } | { viewer: true }

type Source = (typeof FAULT_SOURCES)[number] & { id: string }
const ROWS: Source[] = FAULT_SOURCES.map((s) => ({ ...s, id: s.code }))
export type Notice = {
  tone: "success" | "danger"
  title: string
  description?: string
}

/** 표 칸이 다 들어가는 너비(곳 + 사고 열넷 — F13 · F14는 뒤 순서 12) — 좁으면 표 안 가로 스크롤 */
export const FAULTS_MIN_WIDTH = 1360
/** 남은 시간을 다시 세는 간격 */
const TICK_MS = 30_000

const key = (source: string, fault: string) => `${source}:${fault}`

/** 남은 분(올림 · 1분 아래는 1 · 30분을 넘지 않음 — 화면 시각이 켠 시각보다 조금 앞서도) */
export const leftMin = (until: string, now: number) =>
  Math.min(
    FAULT_TTL_MIN,
    Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000)),
  )

function faultName(f: (typeof FAULT_CATALOG)[number]) {
  return `${f.id} ${f.name}`
}

export function FaultsView({
  data,
  notice,
}: {
  data: FaultsData
  /** 처음 보일 알림(상태 견본의 「성공」 — 실제 화면은 누른 뒤에만) */
  notice?: Notice
}) {
  if ("viewer" in data)
    return (
      <ListPage width="full" header={{ title: F.title }}>
        <Alert
          tone="info"
          title={F.viewer.title}
          description={F.viewer.description}
        />
      </ListPage>
    )
  if ("error" in data) return <FaultsError />
  return <FaultsBoard on={data.on} serverNow={data.now} first={notice} />
}

function FaultsError() {
  const router = useRouter()
  return (
    <ListPage
      width="full"
      header={{ title: F.title, description: F.description }}
    >
      <ErrorState
        variant="block"
        title={F.error}
        description={F.errorHelp}
        onRetry={() => router.refresh()}
        live
      />
    </ListPage>
  )
}

function FaultsBoard({
  on,
  serverNow,
  first,
}: {
  on: FaultOn[]
  serverNow: string
  first?: Notice
}) {
  const router = useRouter()
  const [now, setNow] = useState(() => Date.parse(serverNow))
  const [notice, setNotice] = useState<Notice | null>(first ?? null)
  const [confirm, setConfirm] = useState(false)
  // 누른 칸(응답 · 새로 읽기까지) — 켬 · 끔을 먼저 보이고 실패하면 되돌림
  const [override, setOverride] = useState<Map<string, boolean>>(new Map())
  const [busy, setBusy] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(t)
  }, [])
  // 서버에서 새로 읽으면 누른 칸 표시를 비움(앞 값과 견줘 그리는 중에 — React 「props가 바뀔 때 상태 맞추기」)
  const [seen, setSeen] = useState(on)
  if (seen !== on) {
    setSeen(on)
    setOverride(new Map())
  }

  const live = useMemo(
    () => on.filter((f) => Date.parse(f.until) > now),
    [on, now],
  )
  const untilOf = useMemo(
    () => new Map(live.map((f) => [key(f.source, f.fault), f.until])),
    [live],
  )
  const soonest = live
    .map((f) => f.until)
    .sort()
    .at(0)

  function toggle(
    source: Source,
    fault: (typeof FAULT_CATALOG)[number],
    next: boolean,
  ) {
    const k = key(source.code, fault.code)
    setOverride((m) => new Map(m).set(k, next))
    setBusy(k)
    setNotice(null)
    startTransition(async () => {
      try {
        const r = await setFault({
          source: source.code,
          fault: fault.code,
          on: next,
        })
        if (r.ok) {
          setNotice({
            tone: "success",
            title: next ? F.setOn : F.setOff,
            description: F.what(source.name, faultName(fault)),
          })
          router.refresh()
        } else {
          setOverride((m) => {
            const c = new Map(m)
            c.delete(k)
            return c
          })
          setNotice({ tone: "danger", title: r.message })
        }
      } catch {
        setOverride((m) => {
          const c = new Map(m)
          c.delete(k)
          return c
        })
        setNotice({ tone: "danger", title: F.setError })
      } finally {
        setBusy(null)
      }
    })
  }

  async function clearAll() {
    const r = await clearFaults()
    if (!r.ok) throw new Error(r.message)
    setNotice({ tone: "success", title: F.cleared(r.data.cleared) })
    router.refresh()
  }

  const columns: Column<Source>[] = [
    {
      id: "source",
      label: F.source,
      cell: (r) => r.name,
      isRowHeader: true,
      isNowrap: true,
    },
    ...FAULT_CATALOG.map((f): Column<Source> => ({
      id: f.id,
      label: f.id,
      srLabel: faultName(f),
      isNowrap: true,
      cell: (r) => {
        // 글자만 보면 정산서 P · 모의몰 P가 같아 은행 · 정산서 사고 칸이 판매 곳에도 생김 — 종류까지 보는 판정 하나로
        if (!faultSupported(r.code, f.code)) return ""
        const k = key(r.code, f.code)
        const until = untilOf.get(k)
        const isOn = override.get(k) ?? until !== undefined
        return (
          <Switch
            isSelected={isOn}
            isPending={busy === k}
            onChange={(v) => toggle(r, f, v)}
            aria-label={F.switchName(r.name, faultName(f))}
            description={
              isOn
                ? F.left(until ? leftMin(until, now) : FAULT_TTL_MIN)
                : undefined
            }
          >
            {isOn ? F.on : F.off}
          </Switch>
        )
      },
    })),
  ]

  return (
    <ListPage
      width="full"
      header={{ title: F.title, description: F.description }}
      notice={
        notice ? (
          <Alert
            tone={notice.tone}
            title={notice.title}
            description={notice.description}
          />
        ) : live.length > 0 && soonest ? (
          <Alert
            tone="warning"
            title={F.onCount(live.length)}
            description={F.onHelp(timeText(soonest))}
          />
        ) : undefined
      }
    >
      <Stack gap="card">
        <span>
          <Button
            variant="danger"
            isDisabled={live.length === 0}
            onPress={() => setConfirm(true)}
          >
            {F.clearAll}
          </Button>
        </span>
        <DataTable
          label={F.table}
          columns={columns}
          rows={ROWS}
          minWidth={FAULTS_MIN_WIDTH}
        />
        <Panel title={F.legend} headingLevel={2}>
          <BulletList items={FAULT_CATALOG.map(faultName)} />
        </Panel>
        <ConfirmDialog
          isOpen={confirm}
          onOpenChange={setConfirm}
          title={F.confirm.title}
          tone="danger"
          action={F.confirm.action}
          pendingLabel={F.confirm.pending}
          cancel={F.confirm.cancel}
          onConfirm={clearAll}
        >
          {F.confirm.body(live.length)}
        </ConfirmDialog>
      </Stack>
    </ListPage>
  )
}

/** 불러오는 중(loading.tsx) — 같은 머리 · 뼈대(수집 로그 RunsLoading과 같은 꼴 — 넓은 표 뼈대는 숨은 스크롤 칸에 초점을 남김) */
export function FaultsLoading() {
  return (
    <ListPage
      width="full"
      header={{ title: F.title, description: F.description }}
    >
      <SkeletonGroup label={F.loading}>
        <Skeleton lines={FAULT_SOURCES.length} />
      </SkeletonGroup>
    </ListPage>
  )
}
