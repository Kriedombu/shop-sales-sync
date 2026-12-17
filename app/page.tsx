// SC-2 통합 매출 자리. 로그인한 담당자만 — 본문은 먼저 순서 7에서 채우고, 틀(AdminFrame)은 화면 정리 뒤(3-D)
import { Button, FocusPage, PlainFrame, Prose, Stack } from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { requireSession } from "@/lib/auth/guard"

export default async function Home() {
  const s = await requireSession("/")
  return (
    <PlainFrame>
      <FocusPage
        header={{
          title: COPY.appName,
          description: COPY.home.signedInAs(s.tenant, s.operatorName),
        }}
      >
        <Stack>
          <Prose>
            <p>{COPY.home.preparing}</p>
          </Prose>
          <form
            aria-label={COPY.home.logout}
            action="/api/session/logout"
            method="post"
          >
            <Button type="submit" variant="secondary" fullWidth>
              {COPY.home.logout}
            </Button>
          </form>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
