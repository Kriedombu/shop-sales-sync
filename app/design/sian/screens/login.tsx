// W7 시안 SC-1 로그인 — 체험 버튼 넷(고객사 A · B × 관리자 · 조회자 · REQ-47)의 두 배치를 견준다. 모양은 시안 B · 팔레트 2
// stack: 지금 화면(app/login/page.tsx) — 넷을 세로로(관리자 주 버튼 · 조회자 보조)
// grouped: 고객사마다 작은 제목 + 관리자 · 조회자 두 버튼을 한 줄로
// 판정용이라 누르면 아무 데도 가지 않는다(실제 로그인 요청 없음)
import {
  Button,
  ButtonGroup,
  FocusPage,
  PlainFrame,
  Prose,
  SectionHead,
  Stack,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"

export type LoginLayout = "stack" | "grouped"

function Aside() {
  return (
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
  )
}

export function LoginScreen({ layout }: { layout: LoginLayout }) {
  const accounts = [
    { id: "demo-a", label: COPY.login.tenantA, viewer: false },
    { id: "demo-a-viewer", label: COPY.login.tenantAViewer, viewer: true },
    { id: "demo-b", label: COPY.login.tenantB, viewer: false },
    { id: "demo-b-viewer", label: COPY.login.tenantBViewer, viewer: true },
  ]
  return (
    <PlainFrame>
      <FocusPage
        layout="split"
        header={{
          title: COPY.login.title,
          description: COPY.login.description,
        }}
        aside={{ label: COPY.login.asideLabel, children: <Aside /> }}
      >
        <Stack>
          {layout === "stack"
            ? accounts.map((a) => (
                <Button
                  key={a.id}
                  type="button"
                  fullWidth
                  variant={a.viewer ? "secondary" : "primary"}
                >
                  {a.label}
                </Button>
              ))
            : (["A", "B"] as const).map((t) => (
                <Stack key={t} gap="item">
                  <SectionHead title={`고객사 ${t}`} level={2} />
                  <ButtonGroup align="start" stackNarrow>
                    <Button
                      type="button"
                      aria-label={`고객사 ${t} 관리자로 체험`}
                    >
                      관리자로 체험
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label={`고객사 ${t} 조회자로 체험`}
                    >
                      조회자로 체험
                    </Button>
                  </ButtonGroup>
                </Stack>
              ))}
          <Prose>
            <p>{COPY.login.shared}</p>
          </Prose>
        </Stack>
      </FocusPage>
    </PlainFrame>
  )
}
