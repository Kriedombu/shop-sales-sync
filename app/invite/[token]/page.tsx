// 초대 받기 /invite/[토큰](docs/spec/screens.md 「초대 받기」 · api.md 「POST /api/session/invite」 · E27)
// 초대한 고객사 · 이름 · 역할을 보이고 「들어가기」 → 초대로 들어오기 요청 → 통합 매출로.
// 쓸 수 없는 링크(없음 · 만료 · 이미 씀 · 거둠)는 까닭을 가리지 않고 같은 글 — 「들어가기」 뒤에 쓸 수 없게 된 것도 이 주소로 돌아와 같은 글.
// 누른 뒤는 「들어가는 중」 · 두 번 못 보냄(PendingForm). 링크 값이 다른 곳으로 새지 않게 referrer는 같은 곳에만(no-referrer면 폼 POST의 Origin이 null이 되어 출처 검사가 거절)
import type { Metadata } from "next"
import {
  ButtonGroup,
  DetailList,
  FocusPage,
  PlainFrame,
  Prose,
  Stack,
  TextLink,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { readInvite } from "@/lib/auth/invite"
import { PendingButton, PendingForm } from "@/app/pending-form"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { referrer: "same-origin" }

const I = COPY.screens.invite
const M = COPY.screens.members

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const value = decodeURIComponent(token)
  const invite = await readInvite(value)
  if (!invite)
    return (
      <PlainFrame>
        <FocusPage header={{ title: I.unusable }}>
          <Stack>
            <Prose>
              <p>{COPY.error.inviteUnusable}</p>
            </Prose>
            <TextLink href="/login">{I.toLogin}</TextLink>
          </Stack>
        </FocusPage>
      </PlainFrame>
    )
  return (
    <PlainFrame>
      <FocusPage header={{ title: I.title, description: I.description }}>
        <Stack>
          <DetailList
            items={[
              { label: I.tenant, value: COPY.frame.tenant(invite.tenant) },
              { label: I.name, value: invite.name },
              { label: I.role, value: M.roles[invite.role] },
            ]}
          />
          <PendingForm action="/api/session/invite">
            <input type="hidden" name="token" value={value} />
            <ButtonGroup align="start">
              <PendingButton pendingLabel={COPY.login.entering}>
                {I.enter}
              </PendingButton>
            </ButtonGroup>
          </PendingForm>
          <Prose>
            <p>
              {COPY.demoBadge} · {COPY.login.disclosure}
            </p>
          </Prose>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
