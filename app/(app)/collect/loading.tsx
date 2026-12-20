// SC-3 수집 로그 로딩 — 오늘 실행 · 실행 목록 · 「확인 필요」 칸의 뼈대(RunsLoading · ChecksLoading)
// ListPage의 loading은 쓰지 않았다: 본문을 aria-hidden으로만 감싸 안의 초점 받는 요소(예: react-aria 표 tabindex 0)를 막지 못함
// (axe aria-hidden-focus — docs/시안.md 「kriedombu-ui 제약」 8 · v0.12.0에서 inert로 고쳐짐 · 꼴은 판정 J-35까지 그대로)
// 서버 컴포넌트는 "use client" 파일에서 컴포넌트만 가져온다(값은 클라이언트 참조가 됨 — test/unit/client-boundary.test.mjs)
import { ListPage } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { ChecksLoading } from "./checks-block"
import { RunsLoading } from "./runs-block"

export default function Loading() {
  return (
    <ListPage width="full" header={{ title: COPY.screens.collect.title }}>
      <RunsLoading />
      <ChecksLoading />
    </ListPage>
  )
}
