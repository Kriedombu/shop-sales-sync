// SC-5 사고 스위치 쓰기 · 읽기(docs/spec/api.md 「Server Actions」 setFault · clearFaults · 「사고 손잡이」 · REQ-10 · T-43)
// - 앱은 모의 서버를 HTTP 관리 주소로만 부른다(M15 · MOCK_ADMIN_KEY) — 고객사는 세션의 것만 붙인다(입력에 고객사 없음)
// - 스위치 상태는 모의 서버 쪽에 있으므로 관리 주소가 받은 뒤 사람 행동 기록 한 줄(fault.set · fault.clear)을 쓴다
import {
  FAULT_CATALOG,
  faultOfCode,
  faultSourceOf,
  faultSupported,
} from "../faults/catalog.mjs"
import { invalid, logAction, ok, type OpsResult, type Who } from "./common"

/** 관리 주소 한 번에 기다리는 시간(모의 서버에 닿지 못하면 화면은 「불러오지 못했습니다」) */
export const FAULT_ADMIN_TIMEOUT_MS = 5000

/** 관리 주소를 부르는 틀 — 시험은 fetch를 바꿔 넣는다 */
export type MockAdmin = {
  base: string
  key: string
  fetch: typeof fetch
  /** 한 번 기다리는 시간 — 없으면 FAULT_ADMIN_TIMEOUT_MS(모든 화면 위 띠는 더 짧게) */
  timeoutMs?: number
}

export function mockAdmin(): MockAdmin {
  const base = process.env.MOCK_BASE_URL
  const key = process.env.MOCK_ADMIN_KEY
  if (!base || !key) throw new Error("모의 서버 설정이 없음")
  return { base, key, fetch }
}

/** 켠 적 있는 스위치 한 줄(관리 주소 응답 그대로 · 꺼진 줄도 옴) */
export type FaultState = {
  source: string
  fault: string
  on: boolean
  remaining: number
  expires_at: string
}

/** 켜진 스위치 한 줄(화면용) */
export type FaultOn = {
  source: string
  fault: string
  /** 저절로 꺼지는 시각(ISO) */
  until: string
}

export class FaultAdminError extends Error {
  constructor(readonly status: number) {
    super(`모의 서버 관리 주소 ${status}`)
  }
}

/** 관리 주소 한 번(사고 스위치 · 비밀 다시 만들기가 함께 씀) — 본문이 JSON이 아니면 null */
export async function adminCall<B>(
  io: MockAdmin,
  method: "GET" | "POST",
  path: string,
  body?: object,
): Promise<{ status: number; body: B | null }> {
  const r = await io.fetch(`${io.base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${io.key}`,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}),
    signal: AbortSignal.timeout(io.timeoutMs ?? FAULT_ADMIN_TIMEOUT_MS),
    cache: "no-store",
  })
  return {
    status: r.status,
    body: (await r.json().catch(() => null)) as B | null,
  }
}

type FaultsBody = { faults?: FaultState[]; error?: string }

const call = (
  io: MockAdmin,
  init: { method: "GET"; tenant: string } | { method: "POST"; body: object },
) =>
  init.method === "GET"
    ? adminCall<FaultsBody>(
        io,
        "GET",
        `/mock/_admin/faults?tenant=${encodeURIComponent(init.tenant)}`,
      )
    : adminCall<FaultsBody>(io, "POST", "/mock/_admin/faults", init.body)

/** 지금 켜진 스위치(그 고객사) — 모의 서버에 닿지 못하면 FaultAdminError · 네트워크 오류 */
export async function readFaults(
  tenant: string,
  io: MockAdmin = mockAdmin(),
): Promise<FaultOn[]> {
  const r = await call(io, { method: "GET", tenant })
  if (r.status !== 200 || !Array.isArray(r.body?.faults))
    throw new FaultAdminError(r.status)
  return onOnly(r.body.faults)
}

function onOnly(list: FaultState[]): FaultOn[] {
  return list
    .filter((f) => f.on)
    .map((f) => ({ source: f.source, fault: f.fault, until: f.expires_at }))
}

/** 켜고 끄기(T-43): 그 곳에 없는 사고 · 모르는 곳 · 사고는 칸 오류(INVALID) · 기록 0건 */
export async function setFault(
  who: Who,
  requestId: string,
  input: unknown,
  io: MockAdmin = mockAdmin(),
): Promise<OpsResult<{ until: string | null }>> {
  const i = (input ?? {}) as { source?: unknown; fault?: unknown; on?: unknown }
  const source = typeof i.source === "string" ? i.source : ""
  const fault = typeof i.fault === "string" ? i.fault : ""
  if (!faultSourceOf(source))
    return invalid([{ field: "source", code: "unknown" }])
  if (!faultOfCode(fault)) return invalid([{ field: "fault", code: "unknown" }])
  if (typeof i.on !== "boolean")
    return invalid([{ field: "on", code: "format" }])
  if (!faultSupported(source, fault))
    return invalid([{ field: "fault", code: "unknown" }], "unsupported")
  const r = await call(io, {
    method: "POST",
    body: { tenant: who.tenant, source, fault, on: i.on },
  })
  if (r.status === 400 && r.body?.error === "unsupported_fault")
    return invalid([{ field: "fault", code: "unknown" }], "unsupported")
  if (r.status !== 200 || !Array.isArray(r.body?.faults))
    throw new FaultAdminError(r.status)
  const now = r.body.faults.find(
    (f) => f.source === source && f.fault === fault && f.on,
  )
  await who.db.$transaction((tx) =>
    logAction(tx, who, requestId, "fault.set", { source, fault, on: i.on }),
  )
  return ok({ until: i.on ? (now?.expires_at ?? null) : null })
}

/** 모두 끄기: 켜진 것만 끈다 · 끈 수 · 하나도 없으면 기록 0건 */
export async function clearFaults(
  who: Who,
  requestId: string,
  io: MockAdmin = mockAdmin(),
): Promise<OpsResult<{ cleared: number }>> {
  const on = await readFaults(who.tenant, io)
  for (const f of on) {
    const r = await call(io, {
      method: "POST",
      body: { tenant: who.tenant, source: f.source, fault: f.fault, on: false },
    })
    if (r.status !== 200) throw new FaultAdminError(r.status)
  }
  if (on.length > 0)
    await who.db.$transaction((tx) =>
      logAction(tx, who, requestId, "fault.clear", {
        cleared: on.length,
        faults: on.map((f) => `${f.source}:${f.fault}`),
      }),
    )
  return ok({ cleared: on.length })
}

/** 모든 화면 위 띠용(셸) — 모의 서버가 늦거나 닿지 않으면 띠 없이(화면을 막지 않음) */
export const BAND_TIMEOUT_MS = 1500

export async function faultsForBand(tenant: string): Promise<FaultOn[]> {
  try {
    return await readFaults(tenant, {
      ...mockAdmin(),
      timeoutMs: BAND_TIMEOUT_MS,
    })
  } catch {
    return []
  }
}

/** 사고 번호(F01) — 기록 · 화면 글에 */
export const faultIdOf = (code: string) =>
  FAULT_CATALOG.find((f) => f.code === code)?.id ?? code
