// SC-11 입금 대조 로딩 — 요약 띠 · 줄 모양 자리(SkeletonGroup: 읽는 글 하나 · 조각은 장식 — 에이전트 기록 로딩과 같은 꼴)
import { ListPage, Skeleton, SkeletonGroup, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"

const R = COPY.screens.recon

export default function Loading() {
  return (
    <ListPage width="full" header={{ title: R.title }}>
      <SkeletonGroup label={R.loading}>
        <Stack>
          <Skeleton shape="box" />
          <Skeleton shape="line" width="40%" />
          <Skeleton lines={10} />
        </Stack>
      </SkeletonGroup>
    </ListPage>
  )
}
