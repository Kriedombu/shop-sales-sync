"use client"
// 파일 올리기 · 손 입력 앞 문 — 없는 연결 · 못 읽음 · API 곳이면 그 까닭(넣는 양식을 그리지 않음)
import { useRouter } from "next/navigation"
import {
  ButtonLink,
  EmptyState,
  ErrorState,
  FormPage,
  Skeleton,
  SkeletonGroup,
  Stack,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { FileConn } from "./file-conn"

const C = COPY.screens.connections
const D = C.detail
const U = C.uploadFlow

/** 넣을 수 없으면 그 화면 · 넣을 수 있으면 null */
export function FileGate({
  conn,
  title,
}: {
  conn: FileConn | null | { error: true }
  title: string
}) {
  const router = useRouter()
  if (conn === null)
    return (
      <FormPage layout="one" header={{ title }}>
        <EmptyState
          variant="card"
          title={D.notFound}
          description={D.notFoundHelp}
          level={2}
          actions={
            <ButtonLink href="/connections" variant="outline">
              {D.toList}
            </ButtonLink>
          }
        />
      </FormPage>
    )
  if ("error" in conn)
    return (
      <FormPage layout="one" header={{ title }}>
        <ErrorState
          variant="block"
          title={D.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </FormPage>
    )
  if (!conn.file)
    return (
      <FormPage layout="one" header={{ title }}>
        <EmptyState
          variant="card"
          title={U.notFile}
          description={U.notFileHelp}
          level={2}
          actions={
            <ButtonLink href={`/connections/${conn.id}`} variant="outline">
              {U.back}
            </ButtonLink>
          }
        />
      </FormPage>
    )
  return null
}

/** 불러오는 중(loading.tsx) — 머리 · 뼈대 */
export function FileLoading({
  title,
  label,
}: {
  title: string
  label: string
}) {
  return (
    <FormPage layout="one" width="wide" header={{ title }}>
      <SkeletonGroup label={label}>
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton shape="box" />
          <Skeleton lines={5} />
        </Stack>
      </SkeletonGroup>
    </FormPage>
  )
}
