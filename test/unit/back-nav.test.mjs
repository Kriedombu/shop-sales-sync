// 뒤로 가기 스크롤 되살림(lib/client/back-scroll.tsx) · 옆 메뉴 알림 수(lib/client/notes-read.ts)의 계산 — 재현 R-318 · 브라우저 점검 C5
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { restoreStep } from "../../lib/client/back-scroll"
import { addRead, shownUnread } from "../../lib/client/notes-read"

describe("뒤로 온 화면의 스크롤 되살림 한 걸음", () => {
  const vp = 600
  it("화면이 아직 짧으면 기다림(맨 위로 굴리지 않음)", () => {
    expect(restoreStep(569, { y: 0, height: 700, viewport: vp })).toEqual({
      done: false,
      to: null,
    })
  })
  it("화면이 충분히 길어지면 남긴 위치로", () => {
    expect(restoreStep(569, { y: 0, height: 1400, viewport: vp })).toEqual({
      done: false,
      to: 569,
    })
  })
  it("이미 맞으면 그만(사람이 둔 자리를 다시 건드리지 않음)", () => {
    expect(restoreStep(569, { y: 571, height: 1400, viewport: vp }).done).toBe(
      true,
    )
  })
  it("맨 끝 줄처럼 화면 끝과 같은 위치도 맞출 수 있음", () => {
    expect(restoreStep(800, { y: 0, height: 1400, viewport: vp }).to).toBe(800)
  })
})

describe("옆 메뉴 알림 수 — 그 자리에서 줄이고 서버 값이 바뀌면 서버 값", () => {
  it("읽은 만큼 뺌 · 0 아래로 안 감", () => {
    let r = { base: 3, n: 0 }
    r = addRead(r, 3, 1)
    expect(shownUnread(r, 3)).toBe(2)
    r = addRead(addRead(r, 3, 1), 3, 5)
    expect(shownUnread(r, 3)).toBe(0)
  })
  it("서버 값이 바뀌면(다시 받기 · 새로고침) 그 값 — 앞서 뺀 수를 또 빼지 않음", () => {
    const r = addRead({ base: 3, n: 0 }, 3, 1)
    expect(shownUnread(r, 2)).toBe(2)
    expect(shownUnread(addRead(r, 2, 1), 2)).toBe(1)
  })
})

// 뒤로 · 앞으로로 돌아온 화면은 서버에서 다시 받음(이월 장부 C-030 · R-335) — kui BackForwardRefresh는 「앱에 한 번」: 셸에만
const APP = join(import.meta.dirname, "../../app")
/** app 아래 .tsx 가운데 <BackForwardRefresh 를 그리는 파일(app 기준 경로) @param {string} [dir] @returns {string[]} */
export function backRefreshUsers(dir = APP) {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .filter((f) =>
      /<BackForwardRefresh\b/.test(readFileSync(join(dir, f), "utf8")),
    )
    .sort()
}
describe("뒤로 · 앞으로 다시 받기는 셸에 한 번(C-030)", () => {
  it("app 안에서 그리는 곳은 (app)/shell.tsx 하나", () => {
    expect(backRefreshUsers()).toEqual(["(app)/shell.tsx"])
  })
})
