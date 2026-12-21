// 와이어프레임 SC-6.7 통장 연결 ③ 인증 — 인증 한 단계만 가운데 창(08 Plaid 로그인 꼴 · 인증 그림 3곳이 모두 달라 갈림 → 판정 W13-21)
// 한국 출처 글(빠른조회 + 계좌 비밀번호)에 맞춘 모의 「은행 빠른조회 로그인」 · 동의는 따로 단계 없이 맨 아래 약관 한 줄(2/2)
import { FlatRegion } from "../../../../box"
import { WireDialog } from "../../../../dialog"
import WireBankPick from "../page"

export default function WireBankAuth() {
  return (
    <>
      <WireBankPick />
      <WireDialog title="모의은행 K 빠른조회 로그인" submitLabel="인증">
        <FlatRegion
          name="머리 — 고른 은행 이름 · 첫 글자 원"
          basis="고른 은행을 다음 화면 머리에 보임(4/4) · 닫기 × 오른쪽 위(창 10/10)"
          lines={1}
        />
        <FlatRegion
          name="빠른조회 아이디 · 비밀번호 · 사업자등록번호 — 한 열 · 데모는 시드 값이 채워져 있음"
          basis="인증 꼴 그림 3곳 모두 다름 · 한국 출처 글 셋(빠른조회 · 아이디/비밀번호) · 시드 값 채움(요구 SC-6.7)"
          lines={3}
        />
        <FlatRegion
          name="회색 작은 글 — 「데모: 실제 은행에 연결하지 않습니다」 · 약관 한 줄"
          basis="동의 화면 2곳이 맨 아래 약관 글(2/2 · 얇음) · 데모 표시(명세 데모 상태)"
          lines={1}
        />
      </WireDialog>
    </>
  )
}
