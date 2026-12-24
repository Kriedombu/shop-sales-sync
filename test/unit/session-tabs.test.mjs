// 다른 탭에서 계정이 바뀌면 이 탭이 할 일(lib/client/session-tabs.ts · 팩토리 결함 꼴 계정-10 ② · R-337) — 브라우저 흐름은 e2e settings-screen
import { describe, expect, it } from "vitest"
import { onSessionMsg } from "../../lib/client/session-tabs"

describe("다른 탭의 세션 알림", () => {
  const mine = { tab: "t1", key: "a:demo-a" }
  it("다른 탭 · 다른 열쇠 → 새로 읽음 · 빈 열쇠(로그아웃) → 로그인", () => {
    expect(onSessionMsg(mine, { tab: "t2", key: "b:demo-b" })).toBe("reload")
    expect(onSessionMsg(mine, { tab: "t2", key: null })).toBe("login")
  })
  it("같은 열쇠 · 자기 탭이 보낸 것 → 아무것도 안 함", () => {
    expect(onSessionMsg(mine, { tab: "t2", key: "a:demo-a" })).toBe("none")
    expect(onSessionMsg(mine, { tab: "t1", key: null })).toBe("none")
  })
})
