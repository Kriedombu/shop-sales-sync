// SC-3 수집 로그 로딩 — 머리는 ListPage의 로딩 · 「확인 필요」 표는 빈 줄 뼈대(시안 B의 로딩 상태)
import { DataTable, ListPage, SectionHead, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { CHECK_COLS, CHECKS_MIN_WIDTH } from "./checks-block"

const C = COPY.screens.collect

export default function Loading() {
  return (
    <ListPage
      width="full"
      header={{ title: C.title }}
      loading={{ label: C.loading }}
    >
      <Stack gap="item">
        <SectionHead title={C.checks.title} />
        <DataTable
          label={C.checks.label}
          variant="flush"
          columns={CHECK_COLS}
          rows={[]}
          isLoading
          skeletonRows={5}
          minWidth={CHECKS_MIN_WIDTH}
        />
      </Stack>
    </ListPage>
  )
}
