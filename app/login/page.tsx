// SC-1 로그인(docs/spec/screens.md) — 배치는 가운데 카드 하나(로그인 배치 시안 3 · 결정 D-024):
// 제목 · 데모 설명 → 개인 데모 · 지어낸 데이터 고지 → 고객사마다 작은 제목 + 관리자 · 조회자 버튼 → 체험 계정 안내 → 「해 볼 수 있는 것」 접기
// 폼 하나에 제출 버튼 넷 — 누른 버튼의 name="account" · value가 계정(시험은 이 값으로 고른다: test/e2e/server.mjs loginButton)
import {
  Button,
  ButtonGroup,
  Disclosure,
  FocusPage,
  PlainFrame,
  Prose,
  SectionHead,
  Stack,
} from "kriedombu-ui"
import { redirect } from "next/navigation"
import { COPY } from "@/app/copy"
import { readSession } from "@/lib/auth/guard"
import { safeNextPath } from "@/lib/auth/session-core"

const L = COPY.login

// 고객사마다 관리자 · 조회자(REQ-47) — 조회자는 보조 버튼. 읽는 이름은 고객사까지 넣은 글(보이는 글을 품음)
const TENANTS = [
  {
    name: L.tenantNameA,
    accounts: [
      { id: "demo-a", text: L.asAdmin, label: L.tenantA, viewer: false },
      {
        id: "demo-a-viewer",
        text: L.asViewer,
        label: L.tenantAViewer,
        viewer: true,
      },
    ],
  },
  {
    name: L.tenantNameB,
    accounts: [
      { id: "demo-b", text: L.asAdmin, label: L.tenantB, viewer: false },
      {
        id: "demo-b-viewer",
        text: L.asViewer,
        label: L.tenantBViewer,
        viewer: true,
      },
    ],
  },
]

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const next = safeNextPath((await searchParams).next)
  if (await readSession()) redirect(next)
  return (
    <PlainFrame>
      <FocusPage header={{ title: L.title, description: L.aside }}>
        <Stack>
          <Prose>
            <p>{L.disclosure}</p>
          </Prose>
          <form action="/api/session" method="post">
            <input type="hidden" name="next" value={next} />
            <Stack>
              {TENANTS.map((t) => (
                <Stack key={t.name} gap="item">
                  <SectionHead title={t.name} level={2} />
                  <ButtonGroup align="start" stackNarrow>
                    {t.accounts.map((a) => (
                      <Button
                        key={a.id}
                        type="submit"
                        name="account"
                        value={a.id}
                        variant={a.viewer ? "secondary" : "primary"}
                        aria-label={a.label}
                      >
                        {a.text}
                      </Button>
                    ))}
                  </ButtonGroup>
                </Stack>
              ))}
            </Stack>
          </form>
          <Prose>
            <p>{L.shared}</p>
          </Prose>
          <Disclosure title={L.tryTitle}>
            <Prose>
              <ul>
                {L.tryList.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </Prose>
          </Disclosure>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
