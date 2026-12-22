// 예외 표의 「화면」 칸 ↔ 화면 문구(app/copy.ts) 정적 검사(먼저 순서 9 · 결정 D-038)
// 드러난 원인 꼴: 기록(사건 · 판 · 응답)은 맞게 남는데 화면 · 문구가 명세의 화면 칸을 보이지 않음 — 시험이 DB 값만 단언했다.
// 규칙: ① 예외 표의 모든 줄은 머리와 칸 수가 같다(줄이 끊기지 않음)
//       ② 모든 줄은 아래 SCREEN에 짝이 있다 — 그 문구를 그리는 copy 키 목록, 또는 「허용: 까닭」(화면에 정한 문구가 없는 줄)
//       ③ 화면 칸의 「…」 문구는 짝지은 copy 값(글 · 글을 만드는 함수의 원문) 가운데 하나에 그대로 들어 있다
//       ④ 「허용」 줄의 화면 칸에는 「…」 문구가 없다(약속한 문구를 검사 없이 두지 않음) · SCREEN에 표에 없는 ID가 없다
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { COPY } from "../../app/copy"

const ROOT = join(import.meta.dirname, "../..")

/**
 * 화면이 아직 없는 순서의 줄(디자인 게이트를 지나기 전 — 뒤 순서 13-E에서 copy 키를 넣고 이 표에서 뺌).
 * 그 키가 copy에 생기면 빨강이다(⑤ 미룬 줄은 키가 없을 때만 — 키를 넣고도 검사를 미루지 않게)
 * @type {Record<string, string>}
 */
export const PENDING = {
  E59: "뒤 순서 14-D 운영 지표 화면",
  E60: "뒤 순서 14-D 운영 지표 화면",
}

/** @type {Record<string, string[] | string>} */
const SCREEN = {
  F01: ["screens.events.notes.auth_expired"],
  F02: [
    "screens.job.fix.rate_limited.wait",
    "screens.job.summary.next",
    "screens.events.notes.rate_limited",
  ],
  F03: [
    "screens.job.status.retry_wait",
    "screens.job.fix.http_5xx.title",
    "screens.events.notes.http_5xx",
  ],
  F04: ["screens.events.notes.partial_range"],
  F05: "허용: 상태 「재시도 대기」만 — 화면 칸에 정한 문구 없음",
  F06: "허용: 상태 「재시도 대기」만 — 화면 칸에 정한 문구 없음",
  F07: "허용: 집계 숫자가 바뀔 뿐 문구 없음",
  F08: ["screens.collect.table.cols.stale"],
  F09: ["screens.collect.table.cols.deduped"],
  F10: ["screens.collect.checks.title", "screens.collect.checks.what.gap"],
  F11: [
    "screens.collect.checks.title",
    "screens.collect.checks.what.sameRevision",
    "screens.collect.checks.cols.current",
    "screens.collect.checks.cols.incoming",
  ],
  F12: [
    "screens.collect.checks.title",
    "screens.collect.checks.what.sameRevisedAt",
    "screens.collect.checks.cols.current",
    "screens.collect.checks.cols.incoming",
  ],
  E01: "허용: 실행 줄 수 · 작업 수로 보임(문구 없음)",
  E02: "허용: 경고 띠 — 문구는 E02 판정이 아니라 SC-2 명세",
  E03: "허용: 상태만(재시도 대기 · 실행 중)",
  E04: ["screens.collect.waiting"],
  E05: ["screens.job.fix.db_unavailable.title"],
  E06: [
    "screens.events.types.lease_expired",
    "screens.job.fix.lease_expired.title",
  ],
  E07: "허용: 화면 없음",
  E08: ["screens.events.types.stale_write_rejected"],
  E09: "허용: E08과 같음",
  E10: "허용: 오류 상태 — 문구는 SC-3 명세",
  E11: ["screens.job.status.failed_final", "screens.job.rerun"],
  E12: "허용: 화면 없음(예약 주소)",
  E13: "허용: 로그인 화면으로 보냄",
  E14: ["error.notFound"],
  E15: "허용: 화면 없음",
  E16: "허용: 로그인 화면으로 보냄",
  E17: "허용: 화면 없음(API 거절)",
  E18: ["screens.events.notes.cursor_expired"],
  E19: "허용: 화면 없음",
  E20: [
    "screens.collect.failed.auth",
    "screens.job.fix.auth_invalid.title",
    "screens.job.fix.auth_invalid.link",
  ],
  E21: "허용: 화면 없음",
  E22: ["screens.collect.alreadyRunning"],
  E23: "허용: 칸 오류 문구는 SC-3 창 명세",
  E24: ["screens.job.fix.invalid_response.title"],
  E25: ["screens.sales.provisional"],
  E26: ["screens.sales.viewer.title"],
  E27: ["error.inviteUnusable"],
  E28: ["error.lastAdmin"],
  E29: ["error.demoAccount"],
  E30: "허용: 칸 오류 문구는 SC-7 명세",
  E31: ["screens.sales.export.failed", "screens.collect.download.failed"],
  E32: [
    "screens.collect.cancel.nothing",
    "screens.collect.cancel.nothingHelp",
    "screens.job.status.cancelled",
  ],
  E33: [
    "error.allPaused",
    "screens.collect.skipped",
    "screens.collect.table.states.none",
  ],
  E34: [
    "screens.connections.detail.autoBand",
    "screens.connections.autoPaused",
  ],
  E35: [
    "screens.notify.to.urlBad",
    "screens.notify.to.pending",
    "screens.notify.to.failed",
  ],
  E36: ["screens.connections.uploadFlow.bad", "screens.connections.manual.bad"],
  E37: [
    "screens.connections.uploadFlow.done",
    "screens.connections.manual.done",
  ],
  E38: ["screens.connections.reconnect.auth"],
  E39: ["screens.job.ackDone", "screens.job.status.failed_final"],
  E40: ["screens.collect.resync.running", "screens.collect.resync.runningHelp"],
  // 뒤 순서 12 — 승인형 에이전트
  F13: "허용: 광고비 숫자가 오를 뿐 문구 없음 · 제안 카드 문구는 E46 – E48",
  F14: ["screens.agent.result.media_error"],
  E41: ["screens.agent.failed.title"],
  E42: ["screens.agent.failed.unfinished"],
  E43: "허용: 도구 오류는 기록 상세의 그 단계에 원문 그대로",
  E44: "허용: 같은 카드를 다시 보일 뿐 문구 없음",
  E45: ["screens.agent.proposal.viewer"],
  E46: ["screens.agent.proposal.already"],
  E47: ["screens.agent.result.budget_changed"],
  E48: ["screens.agent.result.media_error", "screens.agent.result.unknown"],
  E49: "허용: 입력 칸 아래 까닭(E49의 화면 칸에 정한 문구 없음 — screens.agent.input.tooLong · tooMany)",
  E50: ["screens.agent.history.notFound"],
  // 뒤 순서 13 — 입금 대조(문구는 app/copy.ts screens.recon · 화면은 13-E)
  F15: ["screens.recon.status.missing"],
  F16: ["screens.recon.status.amount_diff"],
  F17: ["screens.recon.status.batch"],
  F18: ["screens.recon.status.late"],
  F19: ["screens.recon.status.duplicate"],
  F20: ["screens.recon.status.missing"],
  F21: [
    "screens.recon.status.amount_diff",
    "screens.recon.event.reopened_by_change",
  ],
  E51: "허용: 화면 없음(원본 · 건이 한 벌)",
  E52: "허용: 화면 없음(다시 셈 잠금)",
  E53: ["screens.recon.event.reopened_by_change"],
  E54: ["screens.recon.viewerOnly"],
  E55: ["screens.recon.already"],
  E56: "허용: 창 안 오류 글(E56의 화면 칸에 정한 문구 없음)",
  E57: ["screens.recon.notFound"],
  E58: "허용: 칸 아래 오류 글(E58의 화면 칸에 정한 문구 없음)",
  // 뒤 순서 14 — 운영 지표(E59 · E60은 14-D에서 copy 키를 넣고 PENDING에서 뺌) · 성능 기록(사람 실행기 · 게이트)
  E59: ["screens.metrics.rangeTooLong"],
  E60: ["screens.metrics.loadError"],
  E61: "허용: 화면 없음(측정 실행기의 결과 파일)",
  E62: "허용: 화면 없음(측정 실행기의 결과 파일)",
  E63: "허용: 화면 없음(게이트의 단위 시험)",
}

/** 표 줄 → 칸들 */
const cells = (/** @type {string} */ line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim())

/**
 * exceptions.md 글 → 예외 줄(ID · 칸 수 · 머리 칸 수 · 화면 칸)
 * @param {string} md
 */
export function parseRows(md) {
  /** @type {{ id: string, n: number, head: number, screen: string }[]} */
  const rows = []
  let head = 0
  let screenAt = -1
  for (const line of md.split("\n")) {
    if (!line.startsWith("|")) {
      head = 0
      continue
    }
    const c = cells(line)
    if (c[0] === "ID") {
      head = c.length
      screenAt = c.indexOf("화면")
      continue
    }
    if (/^[FE]\d\d$/.test(c[0]) && head)
      rows.push({
        id: c[0],
        n: c.length,
        head,
        screen: screenAt >= 0 ? (c[screenAt] ?? "") : "",
      })
  }
  return rows
}

/** @param {string} path */
const copyAt = (path) =>
  path.split(".").reduce((/** @type {any} */ o, k) => o?.[k], COPY)

/**
 * 어긋남 목록(빈 배열이면 통과)
 * @param {ReturnType<typeof parseRows>} rows
 * @param {Record<string, string[] | string>} map
 * @param {(path: string) => unknown} lookup
 * @param {Record<string, string>} [pending] 화면이 아직 없는 줄(키가 없어야 함)
 */
export function check(rows, map, lookup, pending = {}) {
  /** @type {string[]} */
  const bad = []
  const ids = new Set(rows.map((r) => r.id))
  for (const r of rows) {
    if (r.n !== r.head) bad.push(`${r.id}: 칸 ${r.n}개(머리 ${r.head}개)`)
    const quotes = [...r.screen.matchAll(/「([^」]+)」/g)].map((m) => m[1])
    const m = map[r.id]
    if (m === undefined) {
      bad.push(`${r.id}: 짝 없음(copy 키 또는 「허용: 까닭」)`)
      continue
    }
    if (typeof m === "string") {
      if (!m.startsWith("허용: ")) bad.push(`${r.id}: 「허용: 까닭」 꼴 아님`)
      if (quotes.length)
        bad.push(`${r.id}: 허용 줄인데 화면 칸에 문구 ${quotes.join(" · ")}`)
      continue
    }
    if (pending[r.id]) {
      for (const p of m)
        if (lookup(p) !== undefined)
          bad.push(`${r.id}: ${p}가 생겼는데 미룬 줄(${pending[r.id]})로 남음`)
      continue
    }
    const texts = []
    for (const p of m) {
      const v = lookup(p)
      if (typeof v === "string") texts.push(v)
      else if (typeof v === "function") texts.push(v.toString())
      else bad.push(`${r.id}: copy 키 ${p} 없음`)
    }
    if (!quotes.length) bad.push(`${r.id}: 화면 칸에 「…」 문구 없음`)
    for (const q of quotes)
      if (!texts.some((t) => t.includes(q)))
        bad.push(`${r.id}: 「${q}」를 그리는 문구 없음(${m.join(" · ")})`)
  }
  for (const id of Object.keys(map))
    if (!ids.has(id)) bad.push(`${id}: 표에 없는 ID`)
  return bad
}

describe("예외 표의 화면 칸 ↔ 화면 문구(D-038)", () => {
  const md = readFileSync(join(ROOT, "docs/spec/exceptions.md"), "utf8")
  const rows = parseRows(md)

  it("F01-F21 · E01-E63이 모두 있고 어긋남이 없다", () => {
    expect(rows.filter((r) => r.id.startsWith("F")).length).toBe(21)
    expect(rows.filter((r) => r.id.startsWith("E")).length).toBe(63)
    expect(check(rows, SCREEN, copyAt, PENDING)).toEqual([])
  })

  it("위반 주입: 끊긴 줄 · 짝 없음 · 없는 문구 · 없는 키 · 허용 줄의 문구 · 표에 없는 ID를 잡는다", () => {
    const sample = [
      "| ID | 예외 | 화면 | 시험 |",
      "| --- | --- | --- | --- |",
      "| E01 | 가 | 「있는 글」 | T-01 |",
      "| E02 | 나 |",
      "| E03 | 다 | 「없는 글」 | T-03 |",
      "| E04 | 라 | 「있는 글」 | T-04 |",
      "| E05 | 마 | 「약속한 글」 | T-05 |",
    ].join("\n")
    /** @type {Record<string, unknown>} */
    const fake = { a: "앞 있는 글 뒤", f: () => `있는 글` }
    const lookup = (/** @type {string} */ p) => fake[p]
    const bad = check(
      parseRows(sample),
      { E01: ["f"], E03: ["a"], E04: ["zz"], E05: "허용: 까닭", E99: ["a"] },
      lookup,
    )
    expect(bad).toEqual([
      "E02: 칸 2개(머리 4개)",
      "E02: 짝 없음(copy 키 또는 「허용: 까닭」)",
      "E03: 「없는 글」를 그리는 문구 없음(a)",
      "E04: copy 키 zz 없음",
      "E04: 「있는 글」를 그리는 문구 없음(zz)",
      "E05: 허용 줄인데 화면 칸에 문구 약속한 글",
      "E99: 표에 없는 ID",
    ])
  })

  it("위반 주입: 미룬 줄은 키가 없을 때만 통과 · 키가 생기면 빨강", () => {
    const sample = [
      "| ID | 예외 | 화면 | 시험 |",
      "| --- | --- | --- | --- |",
      "| F01 | 가 | 「아직 없는 글」 | T-01 |",
      "| F02 | 나 | 「생긴 글」 | T-02 |",
    ].join("\n")
    /** @type {Record<string, unknown>} */
    const fake = { made: "생긴 글" }
    const bad = check(
      parseRows(sample),
      { F01: ["later"], F02: ["made"] },
      (p) => fake[p],
      { F01: "뒤 순서 13-E", F02: "뒤 순서 13-E" },
    )
    expect(bad).toEqual(["F02: made가 생겼는데 미룬 줄(뒤 순서 13-E)로 남음"])
  })
})
