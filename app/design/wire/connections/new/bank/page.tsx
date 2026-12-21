// 와이어프레임 SC-6.7 통장 연결 ② 은행 고르기(W13e · 24장 · 12제품) — SC-6.1 따로 쪽을 그대로 잇고(W8c 7/9 · 1차 1:1:1 갈림 → 판정 W13-18)
// 종류 「은행 통장」을 고르면 같은 쪽 안에서 단계가 바뀜 · 검색이 제목 아래 맨 위(5/6) → 은행 타일 바둑판(1차 2/3 · 한국은 목록 → 판정 W13-20)
import { FormPage, Stepper } from "kriedombu-ui"
import { Region } from "../../../box"
import { BANK_STEPS } from "../steps"

export default function WireBankPick() {
  return (
    <FormPage
      header={{
        title: "은행 통장 연결",
        description: "입금 대조에 쓸 통장의 은행을 고르세요",
      }}
    >
      <Stepper label="연결 추가 단계" steps={BANK_STEPS(1)} />
      <Region
        name="은행 검색 — 제목 바로 아래 · 전체 폭"
        basis="검색 맨 위 5/6(1차 2/3)"
        lines={1}
      />
      <Region
        name="은행 타일 바둑판 4열 — 이름 첫 글자 원 + 은행 이름 · 데모는 「모의은행 K」만 고를 수 있음(나머지는 비활성 + 「데모에서는 모의은행 K만」)"
        basis="처음엔 로고 바둑판 3/5(1차 2/3 · 꾸밈 뺌 2/4 반) · SC-6.1 곳 타일 격자와 같은 부품 · 상표 대신 첫 글자 원(추정 — 빈도 근거 아님) · 데모 계정 하나(요구 SC-6.7)"
        lines={5}
      />
      <Region
        name="검색 결과 없음 — 「찾는 은행이 없나요?」 한 줄"
        basis="2/6(얇음 — 20 꼴)"
        lines={1}
      />
      <Region
        name="아래 단추 — 뒤로(왼쪽) · 다음(오른쪽 · 채움)"
        basis="앞으로 단추 채움 8/9 · 취소를 함께 5/9 · SC-6.1 아래 단추 꼴"
        lines={1}
      />
    </FormPage>
  )
}
