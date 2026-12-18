// 시안 판정은 기준 화면(SC-2 · SC-3 · SC-4 · SC-6)만 — 나머지 메뉴 자리는 판정 뒤 기준 화면을 따라 만든다(팩토리 S7)
import { Alert, ListPage } from "kriedombu-ui"

export default function SianOther() {
  return (
    <ListPage width="full" header={{ title: "이 화면은 시안에 없습니다" }}>
      <Alert
        tone="info"
        title="시안은 기준 화면 다섯만 그렸습니다"
        description="통합 매출 · 수집 로그 · 작업 상세 · 연결 목록 · 연결 상세. 나머지 화면은 고른 시안을 따라 만듭니다."
      />
    </ListPage>
  )
}
