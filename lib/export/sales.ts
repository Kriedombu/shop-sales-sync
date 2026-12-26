// 내보내기 표(docs/spec/api.md 「내보내기 주소」 · REQ-21 · T-53)
// - 통합 매출 표 넷은 화면과 같은 함수(lib/sales/view.ts table*)로 숫자를 만든다 — 파일 숫자 = 화면 숫자
// - 금액은 원(수) · 비율은 화면과 같은 글(「3.25」) · 날짜는 ISO(표 프로그램이 날짜로 읽게)
// - 비용 표(costs)는 비용 넣기의 꼴 그대로(머리 「대상 · 값 · 적용 시작일」) — 내보낸 파일을 고쳐 다시 넣을 수 있다(SC-7 설명 글)
// 서버에서만 부른다(세션의 DB)
import { COPY, sourceName } from "../../app/copy"
import type { Session } from "../auth/session-core"
import {
  oneSidedOf,
  ratio2,
  rowStateOf,
  type RowState,
  type SalesQuery,
  type SalesTable,
  trendMarks,
} from "../sales/query"
import {
  tableAds,
  tableChannels,
  tableProducts,
  tableReflected,
  tableTrend,
} from "../sales/view"
import { COST_SHEET_HEADERS } from "../settings/sheet"
import { COST_KINDS, type CostKind } from "../settings/rules"
import type { Cell, Table } from "./file"

const H = COST_SHEET_HEADERS
export { SALES_TABLES, type SalesTable } from "../sales/query"

const C = COPY.screens.sales
/** 상태 칸 글 — 화면 배지와 같은 글(rowStateOf · R-366) */
const state = (s: RowState) =>
  s === "notYet"
    ? C.notYet
    : s === "none" || s === "product" || s === "campaign"
      ? C.rowEmpty[s]
      : C.states[s]
const yes = (b: boolean) => (b ? C.provisional : null)
/** 추이 줄 「잠정」 칸 하나 — 매출 · 광고비 어느 쪽이든 잠정이면 */
const anyMark = (m: { sales: boolean; ad: boolean }) => m.sales || m.ad
/** 받은 줄이 없는 칸은 빈칸 — 화면 「—」와 같음(0원과 가름 · R-359) */
const had = <V>(has: boolean, v: V) => (has ? v : null)

export async function salesTable(
  s: Pick<Session, "db">,
  table: SalesTable,
  q: SalesQuery,
  today: string,
): Promise<Table> {
  if (table === "channels") {
    const rows = await tableChannels(s.db, q, today)
    const k = C.channels.cols
    return {
      sheet: C.channels.title,
      headers: [
        k.name,
        COPY.exports.won(k.sales),
        k.orders,
        k.reflected,
        k.state,
      ],
      rows: rows.map((r): Cell[] => [
        sourceName(r),
        had(r.hasData, r.sales),
        had(r.hasData, r.orders),
        r.reflected,
        state(rowStateOf(r, q, "product")),
      ]),
    }
  }
  if (table === "ads") {
    const rows = await tableAds(s.db, q, today)
    const k = C.ads.cols
    return {
      sheet: C.ads.title,
      headers: [
        k.name,
        COPY.exports.won(k.spend),
        k.imp,
        k.clicks,
        k.reported,
        C.provisional,
        k.reflected,
        k.state,
      ],
      rows: rows.map((r): Cell[] => [
        sourceName(r),
        had(r.hasData, r.adCost),
        had(r.hasData, r.impressions),
        had(r.hasData, r.clicks),
        had(r.hasData, r.reportedRoas),
        yes(r.provisional),
        r.reflected,
        state(rowStateOf(r, q, "campaign")),
      ]),
    }
  }
  if (table === "products") {
    const rows = await tableProducts(s.db, q)
    const k = C.products.cols
    return {
      sheet: C.products.title,
      headers: [k.name, COPY.exports.won(k.sales), k.orders, k.qty],
      // 「상품 정보 없음」 줄은 화면과 같은 이름 · 수량 빈칸(화면 「—」) — 빈 이름 · 0으로 나가던 것(R-340)
      rows: rows.map((r): Cell[] =>
        r.key === "none"
          ? [C.filter.productNone, r.sales, r.orders, null]
          : [r.name, r.sales, r.orders, r.quantity],
      ),
    }
  }
  const [rows, reflected] = await Promise.all([
    tableTrend(s.db, q, today),
    tableReflected(s.db, q, today),
  ])
  const k = C.daily.cols
  const compare = q.compare === "none" ? null : C.filter.compares[q.compare]
  return {
    sheet: C.daily.title.replaceAll(" · ", ""),
    headers: [
      COPY.exports.from,
      COPY.exports.to,
      COPY.exports.won(k.sales),
      COPY.exports.won(k.spend),
      k.roas,
      C.provisional,
      ...(compare
        ? [
            k.compareFrom,
            k.compareTo,
            COPY.exports.won(k.compareSales(compare)),
          ]
        : []),
    ],
    rows: rows.map((r): Cell[] => [
      r.from,
      r.to,
      had(r.hasSales, r.sales),
      had(r.hasAd, r.adCost),
      // 한쪽에만 걸리는 거르기 · 받은 줄 없는 쪽이 있으면 섞은 비율을 내지 않음(R-349 · R-359 · 화면 일별 표와 같음)
      oneSidedOf(q) || !r.hasSales || !r.hasAd
        ? null
        : ratio2(BigInt(r.sales), BigInt(r.adCost)),
      // 화면 일별 표와 같은 판정 — 매출 · 광고비 어느 쪽이든 잠정이면(R-367)
      yes(anyMark(trendMarks(r, reflected))),
      ...(compare ? [r.compareFrom, r.compareTo, r.compareSales] : []),
    ]),
  }
}

/** 비용 한 종류의 모든 줄 — 적용 시작일 · 대상 이름 순. 값은 넣을 때의 꼴(수수료율 · 원가율은 % 수 · 배송비는 원) */
export async function costTable(
  s: Pick<Session, "db">,
  kind: CostKind,
): Promise<Table> {
  const rows: { target: string; value: string; from: string }[] =
    kind === "fee_rate"
      ? await s.db.$queryRaw`
          SELECT src.display_name AS target, c.value::text AS value, to_char(c.effective_from, 'YYYY-MM-DD') AS "from"
          FROM cost_rate c JOIN source src ON src.code = c.target
          WHERE c.kind = ${kind}::cost_kind
          ORDER BY c.effective_from, src.display_name`
      : await s.db.$queryRaw`
          SELECT b.name AS target, c.value::text AS value, to_char(c.effective_from, 'YYYY-MM-DD') AS "from"
          FROM cost_rate c JOIN brand b ON b.id = c.target
          WHERE c.kind = ${kind}::cost_kind
          ORDER BY c.effective_from, b.name`
  return {
    sheet: COPY.screens.costs.kinds[kind].tab,
    headers: [H.target, H.value, H.effectiveFrom],
    rows: rows.map((r): Cell[] => [r.target, Number(r.value), r.from]),
  }
}

export const isCostKind = (v: string): v is CostKind =>
  (COST_KINDS as readonly string[]).includes(v)
