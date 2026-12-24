#!/usr/bin/env node
// SQL 검산 ②③④를 화면과 견줌 — pnpm sql:hand(scripts/sql/hand.sh)가 hand.mjs 뒤에 부른다 · 세션이 따로 돌려도 됨(공개 주소 읽기만)
// 까닭: SQL(앱 코드를 거치지 않음)로 센 숫자와 화면 숫자가 같아야 화면 계산을 믿을 수 있다(사람 확인 액션플랜 「SQL 조회 결과로 확인」).
// 처음엔 사람이 화면 셋을 열어 눈으로 견줬다 — 사용자 2026-12-24 「자동화로 네가 하지그래」(H-29)
// 입력: hand.mjs가 찍은 글(인자 · 기본 .test-tmp/sql-hand.txt) — 같은 꼴을 report()가 쓰고 parseHand()가 읽는다(unit sql-screen이 왕복을 봄)
// 화면: 고객사마다 체험 관리자 계정으로 로그인해 ② 「/」 그 날 · 브랜드 전체 · 부가세 포함 ③ 「/recon」 기본 「최근 30일」 ④ 「/collect/metrics」 기본 「최근 7일」
// 종료 코드: 0 같음 · 1 다름 · 2 확인 못 함(입력 없음 · 날짜가 오늘이 아님 · 화면을 못 읽음)
import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { dateRangeText, dateText } from "kriedombu-ui"
import { kstDay } from "./hand.mjs"

const ROOT = join(import.meta.dirname, "../..")
const BASE = process.env.SQL_SCREEN_BASE ?? "https://shop-sales-sync.vercel.app"
const ACCOUNTS = { a: "demo-a", b: "demo-b" }

/** 「62,805,400원」 · 「-1,000원」 · 「—」 → 수(없으면 null) @param {string} s */
export const num = (s) => {
  const t = s.replace(/[원건%배,\s]/g, "").replace("−", "-")
  return t === "" || t === "—" ? null : Number(t)
}

/** 화면 걸린 시간 글 → 초 · 맞출 폭(화면이 반올림한 자리) @param {string} s */
export function secOf(s) {
  if (s.trim() === "—") return { sec: null, tol: 0 }
  const h = /(\d+)시간/.exec(s)
  const m = /(\d+)분/.exec(s)
  const sc = /([\d.]+)초/.exec(s)
  if (h || m)
    return {
      sec: (h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0) + (sc ? +sc[1] : 0),
      tol: h ? 30 : 0.5,
    }
  return { sec: sc ? +sc[1] : NaN, tol: 0.05 }
}

/**
 * hand.mjs report()가 찍은 글 → 고객사별 숫자
 * @param {string} txt
 */
export function parseHand(txt) {
  const today = /기준 한국 날짜 (\d{4}-\d\d-\d\d)/.exec(txt)?.[1] ?? null
  /** @type {Record<string, any>} */
  const tenants = {}
  for (const part of txt.split(/\n(?=고객사 [AB]\n)/).slice(1)) {
    const t = part.slice(4, 5).toLowerCase()
    const day = /② 통합 매출 어제\((\S+?)\)/.exec(part)
    const s = /매출 (\S+) · 광고비 (\S+) · ROAS (\S+) · 간이 손익 (\S+)/.exec(
      part,
    )
    const rr = /③ 입금 대조 (\S+) – (\S+?)\(/.exec(part)
    const r =
      /정산서 지급액 합 (\S+?)\((\d+)건\) · 맞은 입금 합 (\S+?)\((\d+)건\) · 불일치 (\d+)건 · 기다림 (\d+)건 · 차액 합 (\S+)/.exec(
        part,
      )
    const mr = /④ 운영 지표 (\S+) – (\S+?)\(/.exec(part)
    const m =
      /실패율 (\S+?)\(실패 (\d+) \/ 끝난 작업 (\d+)\) · 처리 건수 (\S+) · 중앙값 (\S+?)초 · p95 (\S+?)초/.exec(
        part,
      )
    if (!day || !s || !rr || !r || !mr || !m) {
      tenants[t] = null // 읽지 못한 고객사(「읽지 못함」 줄) — 견주지 않음
      continue
    }
    const opt = (/** @type {string} */ x) => (x === "—" ? null : Number(x))
    tenants[t] = {
      day: day[1],
      sales: num(s[1]),
      ad: num(s[2]),
      roas: s[3] === "—" ? null : s[3],
      profit: num(s[4]),
      recon: {
        from: rr[1],
        to: rr[2],
        expected: num(r[1]),
        expectedCount: +r[2],
        matched: num(r[3]),
        matchedCount: +r[4],
        open: +r[5],
        waiting: +r[6],
        diff: num(r[7]),
      },
      metrics: {
        from: mr[1],
        to: mr[2],
        rate: m[1] === "—" ? null : Number(m[1].replace("%", "")),
        failed: +m[2],
        jobs: +m[3],
        fetched: num(m[4]),
        p50: opt(m[5]),
        p95: opt(m[6]),
      },
    }
  }
  return { today, tenants }
}

/** 화면 글(main innerText)의 줄 — 이름 줄 다음 줄들 @param {string[]} lines @param {string} label @param {number} n */
function after(lines, label, n = 1) {
  const i = lines.indexOf(label)
  if (i < 0) throw new Error(`화면에 「${label}」 칸이 없음`)
  return lines.slice(i + 1, i + 1 + n)
}

const lines = (/** @type {string} */ text) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

/** ② 통합 매출 화면 글 → 숫자 · 조건 @param {string} text */
export function parseSales(text) {
  const L = lines(text)
  return {
    period: L[L.indexOf("기간") + 1] ?? "",
    sales: num(after(L, "매출")[0]),
    ad: num(after(L, "광고비")[0]),
    roas: (() => {
      const v = after(L, "ROAS")[0].replace("배", "")
      return v === "—" ? null : v
    })(),
    profit: num(after(L, "간이 손익")[0]),
    vat: L.includes("부가세 포함"),
    brandAll: L.includes("브랜드 전체"),
  }
}

/** ③ 입금 대조 요약 띠 → 숫자 · 기간 글 @param {string} text */
export function parseRecon(text) {
  const L = lines(text)
  const [e, ec] = after(L, "정산서 지급액 합", 2)
  const [m, mc] = after(L, "맞은 입금 합", 2)
  const [o, w] = after(L, "불일치 건수", 2)
  return {
    period: L[L.indexOf("기간") + 1] ?? "",
    expected: num(e),
    expectedCount: num(ec),
    matched: num(m),
    matchedCount: num(mc),
    open: num(o),
    waiting: Number(/기다림 (\d+)건/.exec(w)?.[1] ?? NaN),
    diff: num(after(L, "차액 합")[0]),
  }
}

/** ④ 운영 지표 칸 → 숫자 · 기간 글 @param {string} text */
export function parseMetrics(text) {
  const L = lines(text)
  const [rate, of] = after(L, "실패율", 2)
  const fo = /실패 (\d+) \/ 전체 (\d+)/.exec(of)
  return {
    period: L[L.indexOf("기간") + 1] ?? "",
    rate: num(rate),
    failed: fo ? +fo[1] : NaN,
    jobs: fo ? +fo[2] : NaN,
    fetched: num(after(L, "처리 건수")[0]),
    p50: secOf(after(L, "걸린 시간 · 중앙값")[0]),
    p95: secOf(after(L, "걸린 시간 · p95")[0]),
  }
}

/** 화면이 쓰는 짧은 기간 글(「11.25 - 12.24」) — 앱과 같은 kui 함수 @param {string} from @param {string} to @param {string} today */
const shortRange = (from, to, today) =>
  dateRangeText(from, to, { style: "short", today })

/**
 * SQL 숫자와 화면 숫자를 칸마다 견줌
 * @param {any} h parseHand의 고객사 하나
 * @param {{ sales: any, recon: any, metrics: any }} s 화면 셋
 * @param {string} today 한국 날짜(화면 기간 글의 기준)
 * @returns {{ name: string, sql: unknown, screen: unknown, ok: boolean }[]}
 */
export function compare(h, s, today) {
  /** @type {{ name: string, sql: unknown, screen: unknown, ok: boolean }[]} */
  const rows = []
  const eq = (
    /** @type {string} */ name,
    /** @type {unknown} */ sql,
    /** @type {unknown} */ screen,
  ) => rows.push({ name, sql, screen, ok: sql === screen })
  const near = (
    /** @type {string} */ name,
    /** @type {number | null} */ sql,
    /** @type {{ sec: number | null, tol: number }} */ scr,
  ) =>
    rows.push({
      name,
      sql,
      screen: scr.sec,
      ok:
        sql === null
          ? scr.sec === null
          : scr.sec !== null && Math.abs(sql - scr.sec) <= scr.tol + 1e-9,
    })
  const day = dateText(h.day, { style: "short", today })
  eq(
    "② 조건 — 그 날 · 브랜드 전체 · 부가세 포함",
    true,
    s.sales.period.includes(day) && s.sales.brandAll && s.sales.vat,
  )
  eq("② 매출", h.sales, s.sales.sales)
  eq("② 광고비", h.ad, s.sales.ad)
  eq("② ROAS", h.roas, s.sales.roas)
  eq("② 간이 손익", h.profit, s.sales.profit)
  const r = h.recon
  eq("③ 기간", true, s.recon.period.includes(shortRange(r.from, r.to, today)))
  eq("③ 정산서 지급액 합", r.expected, s.recon.expected)
  eq("③ 정산서 건수", r.expectedCount, s.recon.expectedCount)
  eq("③ 맞은 입금 합", r.matched, s.recon.matched)
  eq("③ 맞은 입금 건수", r.matchedCount, s.recon.matchedCount)
  eq("③ 불일치 건수", r.open, s.recon.open)
  eq("③ 기다림 건수", r.waiting, s.recon.waiting)
  eq("③ 차액 합", r.diff, s.recon.diff)
  const m = h.metrics
  eq("④ 기간", true, s.metrics.period.includes(shortRange(m.from, m.to, today)))
  eq("④ 실패율(%)", m.rate, s.metrics.rate)
  eq("④ 실패", m.failed, s.metrics.failed)
  eq("④ 끝난 작업", m.jobs, s.metrics.jobs)
  eq("④ 처리 건수", m.fetched, s.metrics.fetched)
  near("④ 걸린 시간 중앙값(초)", m.p50, s.metrics.p50)
  near("④ 걸린 시간 p95(초)", m.p95, s.metrics.p95)
  return rows
}

/** 체험 관리자 계정으로 화면 셋의 글을 읽음 @param {import("playwright").Browser} browser @param {string} account @param {string} day */
async function readScreens(browser, account, day) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  })
  try {
    const page = await ctx.newPage()
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" })
    await Promise.all([
      page.waitForURL((u) => u.pathname === "/", { timeout: 60000 }),
      page.click(`button[name="account"][value="${account}"]`),
    ])
    /** @type {Record<string, string>} */
    const out = {}
    for (const [k, path] of [
      ["sales", `/?from=${day}&to=${day}`],
      ["recon", "/recon"],
      ["metrics", "/collect/metrics"],
    ]) {
      await page.goto(BASE + path, { waitUntil: "networkidle" })
      await page.waitForFunction(
        () => !document.querySelector('[aria-busy="true"]'),
        null,
        { timeout: 30000 },
      )
      out[k] = await page.locator("main").innerText()
    }
    return out
  } finally {
    await ctx.close()
  }
}

async function main() {
  const file = process.argv[2] ?? join(ROOT, ".test-tmp/sql-hand.txt")
  let txt
  try {
    txt = readFileSync(file, "utf8")
  } catch {
    console.log(
      `\n판정: 확인 못 함 — SQL 검산 글이 없음(${file} — pnpm sql:hand 먼저)`,
    )
    process.exitCode = 2
    return
  }
  const { today, tenants } = parseHand(txt)
  const now = kstDay(Date.now())
  if (today !== now) {
    console.log(
      `\n판정: 확인 못 함 — SQL 검산 기준 날짜 ${today ?? "없음"} ≠ 오늘 ${now}(화면의 「어제」 · 기본 기간이 달라짐 — pnpm sql:hand 다시)`,
    )
    process.exitCode = 2
    return
  }
  const mins = Math.round((Date.now() - statSync(file).mtimeMs) / 60000)
  console.log(
    `화면과 견줌 — ${BASE} · SQL을 잰 뒤 ${mins}분(그사이 수집이 돌면 ③④가 달라질 수 있음)`,
  )
  const { chromium } = await import("playwright")
  const browser = await chromium.launch()
  let bad = 0
  let missing = 0
  try {
    for (const [t, account] of Object.entries(ACCOUNTS)) {
      console.log(`\n고객사 ${t.toUpperCase()} 화면`)
      const h = tenants[t]
      if (!h) {
        console.log("  SQL 숫자가 없음(읽지 못한 고객사) — 견주지 않음")
        missing++
        continue
      }
      try {
        const raw = await readScreens(browser, account, h.day)
        const rows = compare(
          h,
          {
            sales: parseSales(raw.sales),
            recon: parseRecon(raw.recon),
            metrics: parseMetrics(raw.metrics),
          },
          now,
        )
        for (const r of rows)
          console.log(
            `  ${r.ok ? "✓" : "✗"} ${r.name} — SQL ${String(r.sql)} · 화면 ${String(r.screen)}`,
          )
        bad += rows.filter((r) => !r.ok).length
      } catch (e) {
        console.log(
          `  화면을 읽지 못함 — ${/** @type {Error} */ (e).message.split("\n")[0]}`,
        )
        missing++
      }
    }
  } finally {
    await browser.close()
  }
  console.log(
    `\n판정: ${missing ? "확인 못 함" : bad ? "결함" : "통과"} — 화면 ②③④ 다른 칸 ${bad} · 못 읽은 고객사 ${missing}`,
  )
  process.exitCode = missing ? 2 : bad ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main()
