// 와이어프레임 SC-6.7 통장 연결 ④ 계좌 · 기간 — 계좌 고르기와 받을 기간은 같은 화면(기간이 있는 3/3) · 시작일 칸은 계좌 아래(2/3)
// 마지막 「연결」 → 따로 완료 화면 없이 연결 목록의 새 통장 줄(4/5 · 1차 3/3)
import { FormPage, Stepper } from "kriedombu-ui"
import { Region } from "../../../../box"
import { BANK_STEPS } from "../../steps"

export default function WireBankAccounts() {
  return (
    <FormPage
      header={{
        title: "모의은행 K — 계좌 고르기",
        description: "고른 은행 이름 · 첫 글자 원(4/4)",
      }}
    >
      <Stepper label="연결 추가 단계" steps={BANK_STEPS(3)} />
      <Region
        name="계좌 줄 목록 — 체크 · 굵은 계좌 별명 / 아래 가린 번호 「****4097」 · 단추 근처 「n개 고름」"
        basis="이름 보임 4/5 · 여러 개 고르기 4/4 · 1차 줄 · 카드 2/3(한국 표 → 판정 W13-22) · 가림 2/4 반(가린 그림 2/2가 끝 넷 — 요구 가린 번호) · 잔액 1차 2/3(요구 밖 → 판정 W13-23 · 그리지 않음)"
        lines={3}
      />
      <Region
        name="거래 내역 받을 시작일 * — 날짜 칸 하나 · 기본값 허용 범위 맨 앞 날 · 아래 회색 「최대 90일 전까지」"
        basis="시작일 날짜 칸 하나 3/3 · 계좌 아래 2/3 · 필수 2/3 · 기본값 3/3 · 고르는지 자체는 은행 흐름 3/5(1차 · 한국은 고르지 않음 — 요구라 넣음) · 프리셋 0"
        lines={1}
      />
      <Region
        name="아래 단추 — 뒤로(왼쪽) · 연결(오른쪽 · 채움) → 연결 목록으로 돌아가 새 통장 줄(처음 받는 중 → 정상)"
        basis="앞으로 채움 8/9 · 따로 완료 화면 0 · 목록 · 원래 쪽으로 4/5(→ 판정 W13-24 「완료 화면」)"
        lines={1}
      />
    </FormPage>
  )
}
