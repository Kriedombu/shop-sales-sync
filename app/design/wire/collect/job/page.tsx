// 와이어프레임 SC-4 작업 상세(원형 W4 실행 상세 · 1차 표본 11장) — 실행 표 위에 겹치는 서랍
// 닫기 ×로 닫는 겹침 보기 6/9(오른쪽 서랍 4) · 서랍 폭은 근거 약함(잰 값 하나 — 540) → kriedombu-ui Drawer panel(384까지)
// 위에서 아래: 제목 줄(9/9) → 상태(9/10 · 머리 맨 앞) → 머리 요약 정의 목록(6/10) → 표(페이지)별 결과(5/8)
// 우리 요구로 더함(과반 아님): 다시 돌리기 · 취소 · 오류와 해결 안내 · 단계별 진행 · 재개 지점 · 사건 줄 전체 보기(페이지)
import WireCollect from "../page"
import JobDrawer from "./drawer"

export default function WireJob() {
  return (
    <>
      <WireCollect />
      <JobDrawer />
    </>
  )
}
