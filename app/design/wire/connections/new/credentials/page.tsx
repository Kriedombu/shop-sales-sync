// 와이어프레임 SC-6.1 연결 추가 ② 자격 증명 · 시험(W8c)
// 곳 고르기와 다른 화면 4/4 · 제목 곳 이름 + 로고 6/8 · 5/8 · 첫 칸 연결 이름 3/5 · 한 열 4/5 · 도움 글 3/5
// 시험 결과 표시 0/7 — 근거 없음(요구 E38) · 앞으로 단추 하나 5/5 · 도움말 칸 4/7
// 셸 안의 입력이라 FormPage(kriedombu-ui docs/templates.md — FocusPage는 셸 밖) · 단계 표시는 본문 맨 위 · 도움말은 두 열의 사이드 영역
import { FormPage, Stepper } from "kriedombu-ui"
import { Region } from "../../../box"
import { ADD_STEPS } from "../steps"

export default function WireCredentials() {
  return (
    <FormPage
      header={{
        title: "모의몰 P 연결",
        description: "곳 로고 · 이름(6/8 · 5/8)",
      }}
      aside={
        <Region
          name="도움말 — 클라이언트 ID · 비밀을 어디서 찾나"
          basis="도움말 묶음 4/7(자리 갈림)"
          lines={4}
        />
      }
    >
      <Stepper label="연결 추가 단계" steps={ADD_STEPS(1)} />
      <Region
        name="연결 이름 · 브랜드"
        basis="첫 칸 연결 이름 3/5(기본값 곳 이름) · 브랜드(우리 목적지)"
        lines={2}
      />
      <Region
        name="자격 증명 칸 — 한 열 · 이름 위 · 필수 * · 아래 도움 글"
        basis="한 열 4/5 · 필수 4/5 · 도움 글 3/5 · 키 직접 넣기 3/7(데모는 가상 곳이라 OAuth 승인 없음)"
        lines={3}
      />
      <Region
        name="「시험 연결」 + 결과 줄(맞음 ✓ · 자격이 틀림 · 닿지 않음)"
        basis="0/7 — 근거 없음 · 요구 REQ-37 · E38"
        lines={1}
      />
      <Region
        name="아래 단추 — 뒤로(왼쪽) · 저장(오른쪽 · 시험이 맞아야 켜짐)"
        basis="앞으로 단추 하나 5/5 · 자리 갈림 · 명세"
        lines={1}
      />
    </FormPage>
  )
}
