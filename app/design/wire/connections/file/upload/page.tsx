// 와이어프레임 SC-6.5 파일 올리기(W8f · 17장)
// 여러 단계 8/11 · 가로 위 4 · 따로 쪽(회사로 묶으면 4 대 1) · 끌어 놓기 칸 + 단추 · 미리 보기 머리 4/4
// 칸 맞추기 5장(판정 W8-12) · 요약 2/3 · 틀린 줄 번호 0(요구 E37) · 아래 뒤로 왼쪽 · 주 단추 오른쪽 8/10
// 셸 안의 입력이라 FormPage(kriedombu-ui docs/templates.md — FocusPage는 셸 밖) · 단계 표시는 본문 맨 위
import { FormPage, Stepper } from "kriedombu-ui"
import { Region } from "../../../box"

export default function WireUpload() {
  return (
    <FormPage
      header={{
        title: "파일 올리기 — 오프라인 매장(매출)",
        description: "CSV(UTF-8) · 엑셀 첫 시트 · 900KB · 2,000줄까지",
      }}
    >
      <Stepper
        label="파일 올리기 단계"
        steps={[
          { id: "a", label: "파일 고르기", state: "done" },
          { id: "b", label: "머리 확인 · 미리 보기", state: "now" },
          { id: "c", label: "결과", state: "todo" },
        ]}
      />
      <Region
        name="끌어 놓기 칸 + 「파일 고르기」 · 허용 형식 · 크기 · 견본 파일 내려받기"
        basis="끌어 놓기 2 · 단추 + 이름 2(갈림 — 둘을 합침) · 고른 파일 이름 3/4 · 견본 파일 0(요구)"
        lines={2}
      />
      <Region
        name="머리 확인 표 — 원본 머리 → 우리 칸 · ✓ / !"
        basis="칸 맞추기 5장 · 원본 → 상태 → 대상 3/4 · 판정 W8-12(머리 이름이 정해져 있어 고르기 대신 확인)"
        lines={4}
      />
      <Region name="미리 보기 표(원본 머리)" basis="4/4" lines={4} />
      <Region
        name="결과 — 경고 상자 안 요약(전체 · 넣을 · 틀린 줄) + 틀린 줄 목록(파일 줄 번호 · 칸 · 까닭)"
        basis="요약 2/3 · 칸마다 틀린 수 2/3 · 줄 번호 0(요구 E37 — 하나라도 틀리면 0줄) · 다시 올려도 한 번만(E36)"
        lines={3}
      />
      <Region
        name="아래 — 뒤로(왼쪽) · 넣기(오른쪽)"
        basis="뒤로 왼쪽 · 주 단추 오른쪽 5 · 주 단추 오른쪽 아래 8/10"
        lines={1}
      />
    </FormPage>
  )
}
