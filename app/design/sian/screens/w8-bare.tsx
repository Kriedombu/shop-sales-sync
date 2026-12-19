"use client"

// W8 시안 — 앱 셸 밖 둘: SC-1.1 초대 받기(로그인과 같은 가운데 카드 — D-024) · SC-8.2 모의 수신함(바깥 서비스 흉내 — PlainFrame 안 ListDetailPage · W8-15 1안)
// 초대 받기는 W8-2 1안(거절 단추 없음 · 7일 뒤 만료) · 카드 안은 패널을 겹치지 않음
import {
  Alert,
  Button,
  CodeBlock,
  CopyButton,
  DetailList,
  EmptyState,
  FocusPage,
  List,
  ListDetailPage,
  ListRow,
  PlainFrame,
  Prose,
  ReloadButton,
  Row,
  SectionHead,
  Skeleton,
  Stack,
  StatusBadge,
  TextLink,
} from "kriedombu-ui"
import { LONG } from "../data"
import type { ViewState } from "../states"
import { HOOK_BODY, HOOKS, LONG_HOOK_BODY } from "../w8-data"
import { NotApplicable } from "./parts"

const INBOX = "https://mock.example/inbox/a.9f2c7e1b4d8a"

/** SC-1.1 초대 받기 — 로고 행 → 초대 정보(고객사 · 이름 · 역할 배지) → 「들어가기」(카드 폭) → 작은 글(데모 고지 · 만료) */
export function InviteSian({ state: s }: { state: ViewState }) {
  if (s === "rejected")
    return (
      <PlainFrame>
        <FocusPage
          top={<strong>매출 모음</strong>}
          header={{ title: "이 초대 링크는 쓸 수 없습니다" }}
        >
          <Stack>
            <Prose>
              <p>
                링크가 없거나 만료되었거나(7일) 이미 쓴 링크입니다. 관리자에게
                새 링크를 받으세요.
              </p>
            </Prose>
            <TextLink href="/design/palette/login/p2">로그인으로</TextLink>
          </Stack>
        </FocusPage>
      </PlainFrame>
    )
  return (
    <PlainFrame>
      <FocusPage
        top={<strong>매출 모음</strong>}
        header={{
          title: "초대 받기",
          description: "링크로 바로 들어옵니다 — 메일 · 비밀번호가 없습니다",
        }}
        notice={
          s === "error" ? (
            <Alert
              tone="danger"
              title="들어가지 못했습니다"
              description="잠시 뒤 다시 누르세요. 링크는 아직 쓰지 않은 채로 남아 있습니다."
            />
          ) : s === "success" ||
            s === "empty" ||
            s === "forbidden" ||
            s === "many" ? (
            <NotApplicable
              state={s}
              reason={
                s === "success"
                  ? "들어가면 바로 통합 매출로 갑니다(명세). 아래는 누르기 전 화면입니다."
                  : "초대 받기는 한 사람 · 한 링크라 이 상태가 없습니다(명세 · 화면 정리)."
              }
            />
          ) : undefined
        }
      >
        <Stack>
          <DetailList
            items={[
              {
                label: "고객사",
                value:
                  s === "long"
                    ? LONG.brand.replace("브랜드 A1", "고객사 A")
                    : "고객사 A",
              },
              {
                label: "이름",
                value:
                  s === "long"
                    ? "김하늘 — 마케팅팀 겨울 시즌 협업 라인 담당(해외 직구 · 팝업)"
                    : "김하늘",
              },
              {
                label: "역할",
                value: <StatusBadge tone="info">조회자</StatusBadge>,
              },
            ]}
          />
          {s === "loading" ? (
            <Skeleton shape="line" />
          ) : (
            <Button variant="primary" fullWidth isPending={s === "many"}>
              들어가기
            </Button>
          )}
          <Prose>
            <p>
              <small>
                지어낸 데이터로 만든 체험 데모입니다 · 이 링크는 12월
                25일까지(7일) 한 번 쓸 수 있습니다
              </small>
            </p>
          </Prose>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}

/** SC-8.2 모의 수신함 — 왼쪽 받은 웹훅(종류 · 제목 · 받은 시각 오른쪽 끝) · 오른쪽 고른 것의 메타 · 머리글 · 본문 */
export function MockInboxSian({ state: s }: { state: ViewState }) {
  const rows =
    s === "empty"
      ? []
      : s === "many"
        ? Array.from({ length: 12 }, (_, i) => ({
            ...HOOKS[i % HOOKS.length]!,
            id: `h${i}`,
          }))
        : HOOKS
  const top = (
    <Row gap="item">
      <CopyButton value={INBOX} label="주소 복사" />
      <ReloadButton size="sm" />
    </Row>
  )
  if (s === "rejected" || s === "forbidden")
    return (
      <PlainFrame>
        <ListDetailPage
          header={{ title: "모의 수신함" }}
          list={{
            label: "받은 웹훅",
            isEmpty: true,
            children:
              s === "rejected" ? (
                <EmptyState
                  variant="line"
                  title="찾을 수 없습니다 — 주소의 수신함 키를 확인하세요"
                />
              ) : (
                <NotApplicable
                  state={s}
                  reason="모의 수신함은 키를 아는 사람만 엽니다 — 역할이 없습니다."
                />
              ),
          }}
        />
      </PlainFrame>
    )
  return (
    <PlainFrame>
      <ListDetailPage
        header={{
          title: "모의 수신함",
          description:
            s === "long"
              ? `${INBOX}c0e9b7f2a1d6c3e8b5f0a7d2c9e4b1f6a3d8c5e0b7f2a9d4c1e6b`
              : INBOX,
          meta: "최근 50개 · 이 데모의 웹훅만 받습니다",
        }}
        list={{
          label: "받은 웹훅",
          isEmpty: rows.length === 0,
          children: (
            <Stack gap="item">
              {top}
              {s === "error" ? (
                <Alert
                  tone="danger"
                  title="수신함을 불러오지 못했습니다"
                  description="새로 고침을 누르세요."
                />
              ) : s === "loading" ? (
                <Skeleton lines={6} />
              ) : (
                <List
                  label="받은 웹훅"
                  variant="flush"
                  empty={
                    <EmptyState variant="line" title="받은 웹훅이 없습니다" />
                  }
                >
                  {rows.map((h, i) => (
                    <ListRow
                      key={h.id}
                      href={`?id=${h.id}`}
                      title={
                        s === "long" && i === 0
                          ? `끝내 실패 — ${LONG.channel}`
                          : h.title
                      }
                      badge={<StatusBadge tone="neutral">{h.kind}</StatusBadge>}
                      meta={h.at}
                      isUnread={i === 0}
                    />
                  ))}
                </List>
              )}
              {s === "success" ? (
                <NotApplicable
                  state={s}
                  reason="받기만 하는 쪽이라 끝났다고 알릴 동작이 없습니다."
                />
              ) : null}
            </Stack>
          ),
        }}
        detail={
          rows.length === 0 || s === "error" || s === "loading"
            ? undefined
            : {
                label: "고른 웹훅",
                children: (
                  <Stack gap="card">
                    <DetailList
                      items={[
                        { label: "받은 시각", value: "12월 18일 18:00:21" },
                        { label: "키", value: "failed:run-1218-18:job-l-a2" },
                      ]}
                    />
                    <SectionHead title="머리글" level={2} />
                    <DetailList
                      items={[
                        { label: "Content-Type", value: "application/json" },
                        {
                          label: "Idempotency-Key",
                          value: "failed:run-1218-18:job-l-a2",
                        },
                        {
                          label: "User-Agent",
                          value: "shop-sales-sync-webhook/1",
                        },
                      ]}
                    />
                    <SectionHead title="본문" level={2} />
                    <CodeBlock lang="json" copyLabel="본문 복사">
                      {s === "long" ? LONG_HOOK_BODY : HOOK_BODY}
                    </CodeBlock>
                  </Stack>
                ),
              }
        }
      />
    </PlainFrame>
  )
}
