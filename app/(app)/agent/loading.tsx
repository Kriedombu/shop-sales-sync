// SC-10 에이전트 기록 로딩 — 줄 모양 자리(SkeletonGroup: 읽는 글 하나 · 조각은 장식 — 수집 로그 RunsLoading과 같은 꼴 · 판정 J-35)
// ListPage의 loading은 쓰지 않았다(app/(app)/collect/loading.tsx 머리말과 같은 까닭)
import { ListPage, Skeleton, SkeletonGroup, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"

const H = COPY.screens.agent.history

export default function Loading() {
  return (
    <ListPage
      width="full"
      header={{ title: H.title, description: H.description }}
    >
      <SkeletonGroup label={H.loading}>
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton lines={10} />
        </Stack>
      </SkeletonGroup>
    </ListPage>
  )
}
