// 와이어프레임 SC-6 연결 상세(원형 W6 상세 · 12장)
// 위에서 아래: 빵 부스러기(8/9 — 셸 상단 바) → 머리(이름 9/9 · 소스 아이콘 5/9 · 소스 → 목적지 · 상태 배지 1차 3/5 · 오른쪽 멈춤 5/8)
// → 탭(11/11 — 개요 · 상태 첫 탭 9/11 → 기록 둘째 8/11 → 설정 끝 7/11) → 첫 탭: 기간 고르기(5/8) → 시간축 그림(6/8)
import { DetailPage, Tabs } from "kriedombu-ui"
import { Region } from "../../box"

export default function WireConnectionDetail() {
  return (
    <DetailPage
      width="full"
      header={{
        title: "모의몰 P · 브랜드 A1",
        meta: "모의몰 P → 고객사 A DB · 하루 두 번(주기 4/9)",
        badge: { tone: "success", label: "정상" },
      }}
      primaryAction={{
        label: "지금 수집(3/8)",
        href: "/design/wire/connections/detail",
      }}
      secondaryActions={[
        {
          label: "멈추기(5/8 · REQ-34)",
          href: "/design/wire/connections/detail",
        },
        { label: "다시 연결(REQ-37)", href: "/design/wire/connections/detail" },
      ]}
    >
      <Tabs
        label="연결 상세"
        variant="underline"
        items={[
          {
            id: "overview",
            label: "개요",
            content: (
              <>
                <Region name="기간 고르기" basis="첫 탭 본문 5/8" lines={1} />
                <Region
                  name="시간축 그림(최근 실행)"
                  basis="6/8 · REQ-39"
                  lines={6}
                />
                <Region
                  name="요약 칸 — 연속 실패 · 반영 기준 · 다음 예정 · 저절로 멈춤 기준"
                  basis="요약 칸 4/8(절반) · REQ-30 · REQ-35 · REQ-40"
                  lines={2}
                />
                <Region
                  name="해결 안내(끝내 실패일 때)"
                  basis="경고 · 오류 띠 0/10(근거 없음) · REQ-36"
                  lines={1}
                />
              </>
            ),
          },
          {
            id: "history",
            label: "기록",
            content: (
              <Region
                name="이 곳의 실행 · 작업 목록"
                basis="기록 탭 8/11 · SC-3을 이 곳으로 거른 것"
                lines={5}
              />
            ),
          },
          {
            id: "settings",
            label: "설정",
            content: (
              <Region
                name="자격 증명 · 처음부터 다시 받기 · 저절로 멈춤 기준"
                basis="설정 탭 7/11 · REQ-42 · REQ-40"
                lines={4}
              />
            ),
          },
        ]}
      />
    </DetailPage>
  )
}
