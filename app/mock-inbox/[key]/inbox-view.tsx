"use client"
// SC-8.2 모의 수신함 — 목록(최근 50개 · 맨 위 주소 복사 · 새로 고침) · 고른 웹훅(받은 시각 · 키 · 머리글 · 본문 JSON)
// 좁은 너비는 고른 웹훅만 보이고 「받은 목록으로」로 돌아감 · 받은 것이 0이면 ?id=가 있어도 목록(상세 칸이 없어 빈 쪽이 되지 않게)
import {
  Alert,
  CodeBlock,
  CopyButton,
  DetailList,
  EmptyState,
  List,
  ListDetailPage,
  ListRow,
  PlainFrame,
  ReloadButton,
  Row,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  TextLink,
  type StatusTone,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"

const I = COPY.screens.inbox
const K = COPY.screens.notes

export type InboxItem = {
  id: string
  idemKey: string
  at: string
  headers: { label: string; value: string }[]
  body: string
}
export type InboxData =
  | {
      rows: { id: string; kind: string; title: string; at: string }[]
      picked: string | null
      item: InboxItem | null
    }
  | { notFound: true }
  | { error: true }
  | { loading: true }

export function InboxView({
  url,
  inboxKey,
  data,
}: {
  url: string
  inboxKey: string
  data: InboxData
}) {
  const header = url
    ? { title: I.title, description: url, meta: I.meta(50) }
    : { title: I.title }
  if ("notFound" in data)
    return (
      <PlainFrame>
        <ListDetailPage
          header={{ title: I.title }}
          list={{
            label: I.list,
            isEmpty: true,
            children: <EmptyState variant="line" title={I.notFound} />,
          }}
        />
      </PlainFrame>
    )
  const top = (
    <Row gap="item">
      <CopyButton value={url} label={I.copyUrl} />
      <ReloadButton size="sm" />
    </Row>
  )
  if ("error" in data || "loading" in data)
    return (
      <PlainFrame>
        <ListDetailPage
          header={header}
          list={{
            label: I.list,
            isEmpty: true,
            children: (
              <Stack gap="item">
                {url ? top : null}
                {"error" in data ? (
                  <Alert
                    tone="danger"
                    title={I.error}
                    description={I.errorHelp}
                    live="alert"
                  />
                ) : (
                  <SkeletonGroup label={I.loading}>
                    <Skeleton lines={6} />
                  </SkeletonGroup>
                )}
              </Stack>
            ),
          }}
        />
      </PlainFrame>
    )
  const { rows, picked, item } = data
  return (
    <PlainFrame>
      <ListDetailPage
        header={header}
        showDetail={picked !== null && rows.length > 0}
        list={{
          label: I.list,
          isEmpty: rows.length === 0,
          children: (
            <Stack gap="item">
              {url ? top : null}
              <List
                label={I.list}
                variant="flush"
                empty={
                  <EmptyState
                    variant="line"
                    title={I.empty}
                    description={I.emptyHelp}
                  />
                }
              >
                {rows.map((h) => (
                  <ListRow
                    key={h.id}
                    href={`?id=${h.id}`}
                    title={h.title}
                    badge={
                      <StatusBadge
                        tone={(K.kindTone[h.kind] ?? "neutral") as StatusTone}
                      >
                        {K.kinds[h.kind] ?? h.kind}
                      </StatusBadge>
                    }
                    meta={h.at}
                    aria-current={h.id === picked ? "true" : undefined}
                  />
                ))}
              </List>
            </Stack>
          ),
        }}
        detail={
          rows.length === 0
            ? undefined
            : {
                label: I.detail,
                children: (
                  <Stack gap="card">
                    {picked !== null ? (
                      <span>
                        <TextLink href={`/mock-inbox/${inboxKey}`}>
                          {I.back}
                        </TextLink>
                      </span>
                    ) : null}
                    {item ? (
                      <>
                        <SectionHead
                          title={
                            rows.find((r) => r.id === item.id)?.title ??
                            item.idemKey
                          }
                          level={2}
                        />
                        <DetailList
                          items={[
                            { label: I.receivedAt, value: item.at },
                            { label: I.key, value: item.idemKey },
                          ]}
                        />
                        <SectionHead title={I.headers} level={2} />
                        <DetailList items={item.headers} />
                        <SectionHead title={I.body} level={2} />
                        <CodeBlock lang="json" copyLabel={I.copyBody}>
                          {item.body}
                        </CodeBlock>
                      </>
                    ) : (
                      <EmptyState
                        variant="line"
                        title={picked !== null ? I.itemNotFound : I.pick}
                      />
                    )}
                  </Stack>
                ),
              }
        }
      />
    </PlainFrame>
  )
}
