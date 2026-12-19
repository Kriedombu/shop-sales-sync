"use client"
// SC-2 지표 칸 고르기(REQ-24) — 보일 칸 고르기 · 고정(늘 맨 앞) · 순서 바꾸기. 담당자마다 저장(Server Action saveTiles · 조회자도 함)
// 순서: 끌어 옮기기(react-aria 끌어 놓기 — 키보드는 손잡이에서 Enter 뒤 화살표) + 위로 · 아래로 버튼(끌기 대신 한 번 누름 — WCAG 2.5.7)
// kriedombu-ui에 순서를 바꾸는 목록이 없어 react-aria-components GridList에 kui 부품을 넣는다(kriedombu-ui 결함 후보 — docs/시안.md)
import { useState, type RefObject } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react"
import {
  Button as AriaButton,
  DropIndicator,
  GridList,
  GridListItem,
  useDragAndDrop,
  type Key,
} from "react-aria-components"
import {
  Checkbox,
  Divider,
  FormDialog,
  IconButton,
  Prose,
  Row,
  Stack,
  StatusBadge,
  Switch,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { TILE_IDS, type Tile, type TileId } from "@/lib/settings/rules"
import { saveTiles } from "./actions"

const P = COPY.screens.sales.pick
const NAME = COPY.screens.sales.tiles.names

type Item = { id: TileId; shown: boolean; pinned: boolean }

/** 고정한 칸을 앞으로(고정끼리 · 나머지끼리 차례는 그대로) */
const pinFirst = (xs: Item[]) => [
  ...xs.filter((x) => x.pinned),
  ...xs.filter((x) => !x.pinned),
]

/** 저장된 칸 → 고르기 목록(보이는 칸 차례대로 + 숨은 칸) */
export function itemsOf(tiles: readonly Tile[]): Item[] {
  const shown = tiles.map((t) => ({ id: t.id, shown: true, pinned: t.pinned }))
  const rest = TILE_IDS.filter((id) => !tiles.some((t) => t.id === id)).map(
    (id) => ({ id, shown: false, pinned: false }),
  )
  return pinFirst([...shown, ...rest])
}

/** 고르기 목록 → 저장할 칸 */
export const tilesOfItems = (xs: readonly Item[]): Tile[] =>
  xs.filter((x) => x.shown).map((x) => ({ id: x.id, pinned: x.pinned }))

export function TilePicker({
  tiles,
  isOpen,
  onOpenChange,
  returnFocus,
}: {
  tiles: readonly Tile[]
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const router = useRouter()
  const [items, setItems] = useState<Item[]>(() => itemsOf(tiles))
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  // 열 때마다 저장된 값에서 다시 시작
  const open = (o: boolean) => {
    if (o) {
      setItems(itemsOf(tiles))
      setError(null)
    }
    onOpenChange(o)
  }

  const move = (from: number, to: number) =>
    setItems((xs) => {
      if (to < 0 || to >= xs.length) return xs
      const next = [...xs]
      const [x] = next.splice(from, 1)
      next.splice(to, 0, x)
      return pinFirst(next)
    })
  const set = (id: TileId, patch: Partial<Item>) =>
    setItems((xs) =>
      pinFirst(xs.map((x) => (x.id === id ? { ...x, ...patch } : x))),
    )

  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((k) => ({ "text/plain": String(k) })),
    renderDropIndicator: (target) => (
      <DropIndicator target={target}>
        <Divider />
      </DropIndicator>
    ),
    onReorder: (e) => {
      const keys = new Set<Key>(e.keys)
      setItems((xs) => {
        const moving = xs.filter((x) => keys.has(x.id))
        const rest = xs.filter((x) => !keys.has(x.id))
        const at = rest.findIndex((x) => x.id === e.target.key)
        const i = e.target.dropPosition === "after" ? at + 1 : at
        return pinFirst([...rest.slice(0, i), ...moving, ...rest.slice(i)])
      })
    },
  })

  const dirty =
    JSON.stringify(tilesOfItems(items)) !==
    JSON.stringify(tilesOfItems(itemsOf(tiles)))

  return (
    <FormDialog
      title={P.title}
      isOpen={isOpen}
      onOpenChange={open}
      returnFocus={returnFocus}
      isDirty={dirty}
      isPending={pending}
      submitLabel={P.save}
      cancel={P.cancel}
      error={error ? { title: error } : null}
      onSubmit={async (e) => {
        e.preventDefault()
        const next = tilesOfItems(items)
        if (next.length === 0) {
          setError(P.needOne)
          throw new Error(P.needOne)
        }
        setPending(true)
        try {
          const r = await saveTiles({ tiles: next })
          if (!r.ok) {
            if (r.code === "UNAUTHENTICATED") router.push("/login?next=/")
            setError(r.message)
            throw new Error(r.message)
          }
          setError(null)
          router.refresh()
        } finally {
          setPending(false)
        }
      }}
    >
      <Stack gap="item">
        <Prose>
          <p>{P.description}</p>
        </Prose>
        <GridList
          aria-label={P.list}
          items={items}
          dragAndDropHooks={dragAndDropHooks}
          keyboardNavigationBehavior="tab"
        >
          {(x) => {
            const i = items.findIndex((y) => y.id === x.id)
            const name = NAME[x.id]
            return (
              <GridListItem id={x.id} textValue={name}>
                <Row gap="item" align="center" justify="between">
                  <Row gap="tight" align="center" isWrap={false}>
                    <AriaButton slot="drag" aria-label={P.drag(name)}>
                      <GripVertical size={16} aria-hidden />
                    </AriaButton>
                    {name}
                    {x.pinned ? (
                      <StatusBadge tone="info">{P.pinned}</StatusBadge>
                    ) : null}
                  </Row>
                  <Row gap="tight" align="center">
                    <Checkbox
                      aria-label={P.show(name)}
                      isSelected={x.shown}
                      onChange={(v) => set(x.id, { shown: v })}
                    >
                      {P.showShort}
                    </Checkbox>
                    <Switch
                      aria-label={P.pin(name)}
                      isSelected={x.pinned}
                      isDisabled={!x.shown}
                      onChange={(v) => set(x.id, { pinned: v })}
                    >
                      {P.pinned}
                    </Switch>
                    <IconButton
                      label={P.up(name)}
                      icon={<ArrowUp />}
                      variant="ghost"
                      size="sm"
                      isDisabled={i === 0}
                      onPress={() => move(i, i - 1)}
                    />
                    <IconButton
                      label={P.down(name)}
                      icon={<ArrowDown />}
                      variant="ghost"
                      size="sm"
                      isDisabled={i === items.length - 1}
                      onPress={() => move(i, i + 1)}
                    />
                  </Row>
                </Row>
              </GridListItem>
            )
          }}
        </GridList>
      </Stack>
    </FormDialog>
  )
}
