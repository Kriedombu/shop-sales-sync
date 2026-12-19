// SC-8.2 모의 수신함 보기(W8 시안 MockInboxSian · W8-15 1안 — 앱 셸 밖 PlainFrame 안 ListDetailPage) — 바깥 서비스 흉내라 로그인 없이 키를 아는 사람이 연다
// 받는 주소(/mock/inbox/<키> — 웹훅 POST · JSON GET)와 보는 주소(/mock-inbox/<키> — 이 화면)를 나눈다(웹훅 받이 서비스의 흔한 꼴).
// proxy로 한 주소에 둘을 겹치려 했으나 Next가 화면 안 이동 요청(RSC 머리글)을 proxy에 넘기지 않아 구별할 수 없었다(8-H 잼 — docs/decisions.md D-030 8-H)
// 내용은 모의 서버에서 HTTP로 받는다(앱은 모의 서버 DB를 직접 읽지 않음 — M15)
import { dateTimeText } from "kriedombu-ui"
import { InboxView, type InboxData } from "./inbox-view"

export const dynamic = "force-dynamic"

type ListItem = {
  id: string
  idem_key: string
  kind: string | null
  title: string | null
  received_at: string
}
type Item = {
  id: string
  idem_key: string
  headers: unknown
  body: unknown
  received_at: string
}

async function get<T>(
  base: string,
  key: string,
  id?: string,
): Promise<{ status: number; data?: T }> {
  const r = await fetch(
    `${base}/mock/inbox/${encodeURIComponent(key)}${id ? `?id=${encodeURIComponent(id)}` : ""}`,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  )
  return r.status === 200
    ? { status: 200, data: (await r.json()) as T }
    : { status: r.status }
}

export default async function MockInboxPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { key } = await params
  const { id } = await searchParams
  const base = process.env.MOCK_BASE_URL
  const origin = process.env.APP_ORIGIN ?? base ?? ""
  const url = origin
    ? `${new URL(origin).origin}/mock/inbox/${key}`
    : `/mock/inbox/${key}`
  let data: InboxData
  try {
    if (!base) throw new Error("모의 서버 설정이 없음")
    const list = await get<{ items: ListItem[] }>(base, key)
    if (list.status === 404) data = { notFound: true }
    else if (!list.data) throw new Error(`수신함 읽기 ${list.status}`)
    else {
      const one = id ? await get<{ item: Item }>(base, key, id) : null
      if (one && one.status !== 200 && one.status !== 404)
        throw new Error(`웹훅 읽기 ${one.status}`)
      data = {
        rows: list.data.items.map((r) => ({
          id: r.id,
          kind: r.kind ?? "",
          title: r.title ?? r.idem_key,
          at: dateTimeText(r.received_at),
        })),
        picked: id ?? null,
        item: one?.data
          ? {
              id: one.data.item.id,
              idemKey: one.data.item.idem_key,
              at: dateTimeText(one.data.item.received_at),
              headers: Object.entries(
                (one.data.item.headers ?? {}) as Record<string, unknown>,
              ).map(([k, v]) => ({ label: k, value: String(v) })),
              body: JSON.stringify(one.data.item.body, null, 2),
            }
          : null,
      }
    }
  } catch (e) {
    const code =
      (e as { code?: string; name?: string })?.code ??
      (e as { name?: string })?.name ??
      "unknown"
    console.error(`mock inbox 보기 실패 ${code}`)
    data = { error: true }
  }
  return <InboxView url={url} inboxKey={key} data={data} />
}
