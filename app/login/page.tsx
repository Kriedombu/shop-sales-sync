// SC-1 로그인(docs/spec/screens.md). 배치 · 테마는 화면 정리(먼저 순서 3-C)에서 고른 뒤 다시 다듬는다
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
