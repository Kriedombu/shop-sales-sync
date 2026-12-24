"use client"
// SC-8.1 알림함 — W8 시안 AlertsSian(ListPage page · 거르기 한 줄 · 목록 flush · 더 보기 · 보관 각주)
// 줄을 누르면 그 작업 서랍 · 연결 · 통합 매출 기간으로 가고 내 읽음 표시(누른 순간 — 이동을 막지 않음)
// 조회자도 본다(읽음은 내 것만) · 「모두 읽음으로 표시」 — 최근 50개 모두
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  ButtonLink,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterPick,
  List,
  ListPage,
  ListRow,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  type StatusTone,
} from "kriedombu-ui"
import { BackForwardRefresh } from "kriedombu-ui/app/next"
import { COPY } from "@/app/copy"
import { notesRead } from "@/lib/client/notes-read"
import {
  NOTE_FILTERS,
  NOTES_KEEP,
  NOTES_STEP,
  notesSearch,
  type NoteFilter,
  type NoteRow,
  type NotesQuery,
} from "@/lib/data/notifications-query"
import { markRead } from "@/app/(app)/client-actions"

const N = COPY.screens.notes

export type NoteView = NoteRow & { at: string }
export type NotesData =
  | { rows: NoteView[]; total: number; all: number; unread: number }
  | { error: true }

type Notice = {
  tone: "success" | "danger"
  title: string
  description?: string
}

export function NotesView({
  data,
  query,
  viewer,
  notice: first = null,
}: {
  data: NotesData
  query: NotesQuery
  viewer: boolean
  /** 상태 견본(layout-preview) — 처음 알림 */
  notice?: Notice | null
}) {
  const router = useRouter()
  const path = usePathname()
  const [pending, start] = useTransition()
  const [notice, setNotice] = useState<Notice | null>(first)
  const go = (q: Partial<NotesQuery>) =>
    router.push(`${path}${notesSearch(query, { shown: NOTES_STEP, ...q })}`, {
      scroll: false,
    })
  const readAll = () =>
    start(async () => {
      const r = await markRead({ all: true })
      if (!r.ok) {
        setNotice({
          tone: "danger",
          title: N.readAllError,
          description: r.message,
        })
        return
      }
      setNotice({
        tone: "success",
        title: N.readAllDone,
        description: N.readAllHelp,
      })
      router.refresh()
    })
  /** 줄을 누르면(마우스 · Enter) 읽음 — 링크 이동은 그대로 */
  const onRowClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-note]")
    const id = row?.dataset.note
    // 옆 메뉴 「알림 N」은 셸이 그 자리에서 줄임 — 라우터 다시 받기(refresh)는 캐시를 비워 뒤로 온 알림 화면의 스크롤을 잃게 함(C5 · R-318)
    if (id && row?.dataset.unread === "1")
      void markRead({ ids: [id] }).then((r) => r.ok && notesRead(1))
  }

  const err = "error" in data
  const unread = err ? 0 : data.unread
  const notices = [
    viewer ? (
      <Alert
        key="viewer"
        tone="info"
        title={N.viewer.title}
        description={N.viewer.description}
      />
    ) : null,
    notice ? (
      <Alert
        key="notice"
        tone={notice.tone}
        title={notice.title}
        description={notice.description}
        live={notice.tone === "danger" ? "alert" : "status"}
      />
    ) : null,
  ].filter(Boolean)

  return (
    <>
      {/* 뒤로 돌아오면 캐시 화면(스크롤 그대로)을 그린 뒤 읽음 표시를 다시 받음 — kui 명세 103 */}
      <BackForwardRefresh />
      <ListPage
        width="page"
        header={{
          title: N.title,
          description: err ? undefined : N.description(unread, NOTES_KEEP),
        }}
        {...(err || data.all === 0
          ? {}
          : {
              primaryAction: {
                label: N.readAll,
                onPress: readAll,
                isPending: pending,
                isDisabled: unread === 0,
                disabledReason: N.description(0, NOTES_KEEP),
              },
            })}
        secondaryActions={
          viewer ? [] : [{ label: N.settings, href: "/settings/notify" }]
        }
        notice={
          notices.length === 0 ? undefined : notices.length === 1 ? (
            notices[0]
          ) : (
            <Stack>{notices}</Stack>
          )
        }
      >
        {err ? (
          <ErrorState
            variant="block"
            title={N.error}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : data.all === 0 ? (
          <EmptyState
            variant="card"
            title={N.empty}
            description={N.emptyHelp}
            level={2}
          />
        ) : (
          <Stack gap="card">
            <FilterBar label={N.filters}>
              <FilterPick
                label={N.filter.label}
                clearable={false}
                value={query.filter}
                onChange={(v) => go({ filter: (v ?? "all") as NoteFilter })}
                options={NOTE_FILTERS.map((f) => ({
                  value: f,
                  label: N.filter[f],
                }))}
              />
            </FilterBar>
            <div onClickCapture={onRowClick}>
              <List
                label={N.list}
                variant="flush"
                empty={<EmptyState variant="line" title={N.none} />}
              >
                {data.rows.map((n) => (
                  <ListRow
                    key={n.id}
                    data-note={n.id}
                    data-unread={n.unread ? "1" : "0"}
                    href={n.href}
                    title={n.title}
                    description={n.body}
                    badge={
                      <StatusBadge
                        tone={(N.kindTone[n.kind] ?? "neutral") as StatusTone}
                      >
                        {N.kinds[n.kind]}
                      </StatusBadge>
                    }
                    meta={n.at}
                    isUnread={n.unread}
                  />
                ))}
              </List>
            </div>
            {data.total > data.rows.length ? (
              <span>
                <ButtonLink
                  variant="outline"
                  href={`${path}${notesSearch(query, { shown: query.shown + NOTES_STEP })}`}
                  scroll={false}
                >
                  {N.more(data.rows.length, data.total)}
                </ButtonLink>
              </span>
            ) : null}
            {data.all > NOTES_KEEP ? (
              <small>{N.keep(data.all, NOTES_KEEP)}</small>
            ) : null}
          </Stack>
        )}
      </ListPage>
    </>
  )
}

/** 불러오는 중(loading.tsx) */
export function NotesLoading() {
  return (
    <ListPage width="page" header={{ title: N.title }}>
      <SkeletonGroup label={N.loading}>
        <Skeleton lines={6} />
      </SkeletonGroup>
    </ListPage>
  )
}
