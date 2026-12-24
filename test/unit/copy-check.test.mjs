// 문구 검사(scripts/copy-check.mjs · 이월 장부 C-039 · 결정 D-056) — 화면 글은 app/copy.ts 한 곳 · 합니다체.
// 견본은 위반 주입: 옛 꼴(copy 밖 단위 글 · 「…세요」 · 「…할까요?」 · 반말)은 빨강 · 새 꼴은 초록
import { describe, expect, it } from "vitest"
import {
  check,
  outsideCopy,
  styleViolations,
  targets,
} from "../../scripts/copy-check.mjs"

/** @param {string} file @param {string} src */
const one = (file, src) => [{ file, src }]

describe("문구 검사", () => {
  it("레포 전체가 통과", () => {
    expect(check()).toEqual([])
  })

  it("① copy 밖 한글 화면 글 — 단위 · JSX 글 · 메타 제목은 빨강, COPY를 거치면 초록", () => {
    const f = "app/(app)/x-view.tsx"
    expect(outsideCopy(one(f, "const won = (n) => `${n}원`"))).toHaveLength(1)
    expect(outsideCopy(one(f, "const a = <b>홈으로</b>"))).toHaveLength(1)
    expect(
      outsideCopy(one(f, 'const m = { title: "페이지를 찾을 수 없습니다" }')),
    ).toHaveLength(1)
    expect(
      outsideCopy(one(f, "const won = (n) => `${n}${COPY.unit.won}`")),
    ).toEqual([])
  })

  it("① 개발자 글(console · new Error · failSoft)은 뺌 — 다른 부름 안의 글은 빼지 않음", () => {
    const f = "app/(app)/x/page.tsx"
    expect(outsideCopy(one(f, 'console.error("작업 읽기 실패", e)'))).toEqual(
      [],
    )
    expect(
      outsideCopy(one(f, "console.error(`${what} 읽기 실패`, e)")),
    ).toEqual([])
    expect(
      outsideCopy(one(f, 'throw new Error("모의 서버 설정이 없음")')),
    ).toEqual([])
    expect(outsideCopy(one(f, 'p.catch(failSoft("실행 목록"))'))).toEqual([])
    expect(outsideCopy(one(f, 'show("실행 목록")'))).toHaveLength(1)
    expect(
      outsideCopy(one(f, 'console.error(() => show("실행 목록"))')),
    ).toHaveLength(1)
  })

  it("② 해요체 · 반말 끝맺음은 빨강, 합니다체는 초록", () => {
    const f = "app/copy.ts"
    for (const bad of [
      '"다시 시도하세요."',
      '"이 실행을 취소할까요?"',
      '"찾는 은행이 없나요? — 데모"',
      '"무엇을 받나요"',
      "`${n}번 실패했어요.`",
      '"수집을 멈춘다."',
    ])
      expect(styleViolations(one(f, `const c = ${bad}`)), bad).toHaveLength(1)
    for (const good of [
      '"다시 시도하십시오."',
      '"이 실행을 취소하시겠습니까?"',
      '"찾는 은행이 없습니까? — 데모"',
      '"무엇을 받습니까"',
      "`${n}번 실패했습니다.`",
      '"수집을 멈춥니다."',
    ])
      expect(styleViolations(one(f, `const c = ${good}`)), good).toEqual([])
  })

  it("② 조사 — 괄호 조사 · 값 뒤 고정 조사는 빨강, 도우미로 고르면 초록(블랙박스 채점 1회차)", () => {
    const f = "app/copy.ts"
    for (const bad of [
      "(who) => `${who}이(가) 승인`",
      "(name) => `${name}을(를) 뺍니다.`",
      "(what) => `${what}은 관리자에게 부탁하십시오.`",
      "(next) => `${next}으로 줄입니다.`",
      "(tab) => `${tab}를 불러오지 못했습니다`",
    ])
      expect(styleViolations(one(f, `const c = ${bad}`)), bad).toHaveLength(1)
    for (const good of [
      "(who) => `${who}${iGa(who)} 승인`",
      "(n) => `${n}원으로 줄입니다.`",
      "(n) => `${n}이상`",
      '"고객사 A가 승인"',
    ])
      expect(styleViolations(one(f, `const c = ${good}`)), good).toEqual([])
  })

  it("② 모델 지시문 표시가 붙은 선언과 개발자 글은 뺌 — 표시가 없으면 빨강", () => {
    const f = "lib/agent/x.ts"
    const prompt = 'export function sys() {\n  return ["너는 도우미다."]\n}'
    expect(styleViolations(one(f, prompt))).toHaveLength(1)
    expect(
      styleViolations(
        one(f, `// copy-check: 모델 지시문 — 모델이 읽음\n${prompt}`),
      ),
    ).toEqual([])
    expect(styleViolations(one(f, 'throw new Error("읽지 못했다.")'))).toEqual(
      [],
    )
  })

  it("보는 곳 — 시안 · 와이어프레임 기록은 ①②에서 빼고, 상태 견본은 ②만", () => {
    const t = targets([
      "app/copy.ts",
      "app/(app)/sales-view.tsx",
      "app/design/sian/data.ts",
      "app/layout-preview/agent/samples.ts",
      "lib/collect/queue.mjs",
      "scripts/guard.mjs",
    ])
    expect(t.outside).toEqual(["app/(app)/sales-view.tsx"])
    expect(t.style).toEqual([
      "app/copy.ts",
      "app/layout-preview/agent/samples.ts",
      "lib/collect/queue.mjs",
    ])
  })
})
