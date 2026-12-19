// SC-6.1 연결 추가(docs/spec/screens.md SC-6 · W8 시안 AddSian · CredentialsSian · 결정 8-6 ①)
// ① 곳 고르기(검색 · 갈래 · 곳 타일 — 연결됨 N) → ② API 곳은 이미 브랜드마다 연결돼 있어 「연결됨」과 다시 연결로(같은 곳을 두 번 연결하지 않음)
//    · 파일로 넣는 곳(매출 · 광고비)은 이름 · 브랜드만 넣어 만든 뒤 그 연결 상세로. 고른 곳은 주소 ?source=
import { requireSession } from "@/lib/auth/guard"
import {
  brandList,
  connectionsOfSource,
  sourceTiles,
} from "@/lib/data/connections"
import { connViewOf } from "../conn-view"
import { AddView, type AddProps, type SourceTile } from "./add-view"

export const dynamic = "force-dynamic"

const codeOf = (e: unknown) =>
  (e as { code?: string; name?: string })?.code ??
  (e as { name?: string })?.name ??
  "unknown"

export default async function NewConnectionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const s = await requireSession("/connections/new")
  const viewer = s.role !== "admin"
  const code = (await searchParams).source
  let tiles: SourceTile[]
  try {
    tiles = await sourceTiles(s)
  } catch (e) {
    console.error(`source tiles 읽기 실패 ${codeOf(e)}`)
    return <AddView viewer={viewer} tiles={{ error: true }} pick={null} />
  }
  if (!code) return <AddView viewer={viewer} tiles={tiles} pick={null} />
  const tile = tiles.find((t) => t.code === code)
  if (!tile)
    return <AddView viewer={viewer} tiles={tiles} pick={{ unknown: true }} />
  let pick: AddProps["pick"]
  try {
    pick =
      tile.transport === "api"
        ? {
            api: tile,
            rows: (await connectionsOfSource(s, tile.code)).map(connViewOf),
          }
        : { file: tile, brands: await brandList(s) }
  } catch (e) {
    console.error(`source pick 읽기 실패 ${codeOf(e)}`)
    pick = { error: true }
  }
  return <AddView viewer={viewer} tiles={tiles} pick={pick} />
}
