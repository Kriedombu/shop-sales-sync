// SC-1 로그인(docs/spec/screens.md). 배치 L4 A — 옆 칸에 데모 설명(해 볼 수 있는 것 · 지원자 개인 데모 · 지어낸 데이터)
import { Button, FocusPage, PlainFrame, Prose, Stack } from "kriedombu-ui"
import { redirect } from "next/navigation"
import { COPY } from "@/app/copy"
import { readSession } from "@/lib/auth/guard"
import { safeNextPath } from "@/lib/auth/session-core"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const next = safeNextPath((await searchParams).next)
  if (await readSession()) redirect(next)
  const accounts = [
    { id: "demo-a", label: COPY.login.tenantA },
    { id: "demo-b", label: COPY.login.tenantB },
  ]
  return (
    <PlainFrame>
      <FocusPage
        layout="split"
        header={{
          title: COPY.login.title,
          description: COPY.login.description,
        }}
        aside={{
          label: COPY.login.asideLabel,
          children: (
            <Prose>
              <p>{COPY.login.aside}</p>
              <p>
                <strong>{COPY.login.tryTitle}</strong>
              </p>
              <ul>
                {COPY.login.tryList.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p>{COPY.login.disclosure}</p>
            </Prose>
          ),
        }}
      >
        <Stack>
          {accounts.map((a) => (
            <form
              key={a.id}
              aria-label={a.label}
              action="/api/session"
              method="post"
            >
              <input type="hidden" name="account" value={a.id} />
              <input type="hidden" name="next" value={next} />
              <Button type="submit" fullWidth>
                {a.label}
              </Button>
            </form>
          ))}
          <Prose>
            <p>{COPY.login.shared}</p>
          </Prose>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
