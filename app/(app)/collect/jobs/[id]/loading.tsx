// SC-4.1 사건 줄 로딩 — 머리 + 줄 모양 뼈대(SkeletonGroup: 읽는 글 하나 · 조각은 장식)
// 로그인 확인은 바깥 app/(app)/collect/layout.tsx가 이 경계 앞에서 한다(307이 200 스트림으로 바뀌지 않게)
import { DetailPage, Skeleton, SkeletonGroup } from "kriedombu-ui"
import { COPY } from "@/app/copy"

export default function Loading() {
  return (
    <DetailPage width="full" header={{ title: COPY.screens.events.title }}>
      <SkeletonGroup label={COPY.screens.events.loading}>
        <Skeleton lines={8} />
      </SkeletonGroup>
    </DetailPage>
  )
}
