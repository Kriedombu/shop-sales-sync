#!/usr/bin/env node
// README 대표 그림(docs/readme/sales-1280.png) — 공개 주소의 통합 매출 첫 화면을 체험 계정(고객사 A 관리자)으로 1280 × 800에 찍는다.
// 화면 글을 바꿔 다시 배포한 뒤 세션이 돌림(H-28 · 결정 D-054): node scripts/readme-shot.mjs
// 공개 데모를 바꾸지 않는다(로그인 · 읽기만). 첫 판(2026-12-23 G-6)은 스크립트 없이 찍어 다시 찍는 법이 남지 않았다
// 날은 그저께(한국 시각)로 고정 — 「어제」는 06시 예약 수집 전이면 18시까지만 든 반쪽 날이라 전날 대비가 크게 꺾여 보인다
// (2026-12-24 03시에 「어제」로 찍자 매출 ▼34.7% · 광고비 ▼68.3%). 다른 날은 DAY=YYYY-MM-DD
import { join } from "node:path"
import { chromium } from "playwright"

const B = "https://shop-sales-sync.vercel.app"
const OUT = join(import.meta.dirname, "../docs/readme/sales-1280.png")
const kst = new Date(Date.now() + 9 * 3600_000 - 2 * 86400_000)
const DAY = process.env.DAY ?? kst.toISOString().slice(0, 10)

const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    reducedMotion: "reduce",
  })
  await page.goto(B + "/login", { waitUntil: "networkidle" })
  await Promise.all([
    page.waitForURL((u) => u.pathname === "/", { timeout: 60000 }),
    page.click('button[name="account"][value="demo-a"]'),
  ])
  await page.goto(`${B}/?from=${DAY}&to=${DAY}`, { waitUntil: "networkidle" })
  await page.waitForFunction(
    () => !document.querySelector('[aria-busy="true"]'),
    null,
    { timeout: 30000 },
  )
  const text = await page.locator("main").innerText()
  for (const want of ["ROAS", "손익분기 ROAS", "수집 상태"])
    if (!text.includes(want)) throw new Error(`화면에 「${want}」가 없음`)
  await page.screenshot({ path: OUT })
  console.log(`찍음: docs/readme/sales-1280.png · ${DAY}`)
} finally {
  await browser.close()
}
