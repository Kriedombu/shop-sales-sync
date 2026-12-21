// demo:sales와 sql:plans가 함께 쓰는 데이터 준비(먼저 순서 7-I · 10): 모의 서버에서 모든 계정을 실제로 5주 받고,
// 관리자 화면이 부르는 액션 그대로 비용 · 목표 · 파일로 넣는 곳 · 손 입력을 넣는다. 한 곳에 두어 두 실행기가 같은 데이터를 본다
import { buildActions, callAction, login, say } from "./kit.mjs"

const DAY = 86400000
export const kst = (/** @type {number} */ ms) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10)
export const addDays = (/** @type {string} */ d, /** @type {number} */ n) =>
  kst(Date.parse(`${d}T00:00:00Z`) - 9 * 3600000 + n * DAY)

/**
 * @param {Awaited<ReturnType<typeof import("./kit.mjs").startDemo>>} d
 * @param {string} today 한국 날짜
 */
export async function prepareSalesData(d, today) {
  const from = addDays(today, -7)
  const to = addDays(today, -1)
  const month = `${to.slice(0, 7)}-01`
  // 1. 받기 — 5주(목표 진도의 달 1일 · 비교 기간을 덮음)
  const start = Date.parse(`${addDays(today, -35)}T00:00:00Z`) - 9 * 3600000
  await d.enqueue("manual", { from: new Date(start), to: new Date() })
  let r = await d.run()
  for (let i = 0; r.waiting > 0 && i < 20; i++) r = await d.run()
  const [got] = await d.sql(
    "SELECT count(*)::int AS raw, (SELECT count(*) FROM collect_job WHERE status <> 'done')::int AS not_done FROM raw_record",
  )
  say(
    `\n1. 모든 계정 받기(5주): 원본 ${got.raw}줄 · 끝나지 않은 작업 ${got.not_done}`,
  )

  // 2. 비용 · 목표 — 관리자 화면이 부르는 액션 그대로(수수료 mall-p는 기간 중간부터 · b2 원가율은 넣지 않음)
  const admin = await login(d.base, "demo-a")
  const actions = buildActions()
  const act = (/** @type {string} */ name, /** @type {unknown} */ input) => {
    const a = actions.find((x) => x.name === name)
    if (!a) throw new Error(`빌드에 ${name} 없음`)
    return callAction(d.base, a, [input], admin)
  }
  const old = addDays(today, -60)
  const mid = addDays(from, 3)
  const costs = [
    { kind: "fee_rate", target: "mall-p", value: 10, effectiveFrom: mid },
    { kind: "fee_rate", target: "mall-c", value: 5, effectiveFrom: old },
    { kind: "fee_rate", target: "mall-o", value: 7.5, effectiveFrom: old },
    { kind: "fee_rate", target: "mall-l", value: 6, effectiveFrom: old },
    { kind: "cogs_rate", target: "b1", value: 40, effectiveFrom: old },
    { kind: "shipping_won", target: "b1", value: 3000, effectiveFrom: old },
    { kind: "shipping_won", target: "b2", value: 2500, effectiveFrom: old },
  ]
  for (const c of costs) {
    const res = await act("setCosts", {
      kind: c.kind,
      via: "table",
      rows: [
        { target: c.target, value: c.value, effectiveFrom: c.effectiveFrom },
      ],
    })
    if (!res.includes('"ok":true'))
      throw new Error(`비용 넣기 실패 ${c.kind} ${c.target}`)
  }
  for (const [brand, sales] of [
    ["b1", 900000000],
    ["b2", 700000000],
  ]) {
    const res = await act("setTargets", {
      brand,
      month: month.slice(0, 7),
      values: { sales, ad_cost: null, roas: null },
    })
    if (!res.includes('"ok":true')) throw new Error(`목표 넣기 실패 ${brand}`)
  }
  say(
    `2. 관리자 액션으로 비용 ${costs.length}줄 · 목표 2줄(b1 · b2 매출 ${month.slice(0, 7)})`,
  )
  // 2-1. 파일로 넣는 매출 곳(b1) + 손 입력 두 줄 — 채널별 표의 「API 곳은 늘 · 파일 곳은 연결했을 때만」과
  //   주문 수 정의(파일 줄의 「주문 수」 칸 · 없으면 줄 하나 = 주문 하나 — 배송비 · 상품별 「상품 정보 없음」에도)를 함께 견준다(2026-12-20 H-4)
  const fileRes = await act("addFile", {
    kind: "sales",
    brand: "b1",
    name: "오프라인 행사 매출",
  })
  const fileAccount = /"accountId":"([^"]+)"/.exec(fileRes)?.[1]
  if (!fileAccount)
    throw new Error(`파일 곳 만들기 실패 ${fileRes.slice(0, 300)}`)
  const manualRows = [
    { day: addDays(from, 1), key: "행사 A", amountWon: 1234500, orders: 7 },
    { day: addDays(from, 2), amountWon: 500000 },
  ]
  const manualRes = await act("addRows", {
    accountId: fileAccount,
    rows: manualRows,
  })
  if (!manualRes.includes('"ok":true'))
    throw new Error(`손 입력 실패 ${manualRes.slice(0, 300)}`)
  say(
    `   파일로 넣는 매출 곳(b1) · 손 입력 ${manualRows.length}줄(주문 수 칸 7 · 칸 없음)`,
  )
  return { from, to, month, admin, costs, manualRows, raw: got.raw }
}
