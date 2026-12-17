// 뼈대 단계의 첫 화면 — 화면 정리(화면 목록과 배치)를 승인받은 뒤 바꾼다
import { FocusPage, PlainFrame, Prose } from "kriedombu-ui"

export default function Home() {
  return (
    <PlainFrame>
      <FocusPage
        header={{
          title: "매출 · 광고비 통합",
          description: "개인 데모를 준비하고 있습니다.",
        }}
      >
        <Prose>
          <p>
            여러 판매 채널과 광고 매체의 매출 · 광고비를 모아 통합 손익을
            봅니다.
          </p>
        </Prose>
      </FocusPage>
    </PlainFrame>
  )
}
