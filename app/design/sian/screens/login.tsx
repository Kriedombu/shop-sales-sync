// 시안 SC-1 로그인 — 체험 버튼 넷(고객사 A · B × 관리자 · 조회자 · REQ-47)과 데모 설명을 담는 배치 여러 벌. 모양은 시안 B · 팔레트 2(본문 흰색 — D-023)
// 근거는 레포 밖 조사 기록 research/shop-sales-sync/login/L-sources.md(실제 로그인 18 · 데모 진입 17 · 디자인 시스템 6 = 41곳)
//   stack     지금 화면(app/login/page.tsx) — 좌우 반반 · 버튼 넷 세로
//   grouped   좌우 반반 · 고객사마다 작은 제목 + 두 버튼(W7 시안 판정 S7-2 · D-023) — 좌우 두 칸 5/41 · 데모 진입 사례 #19 #28 #43
//   center    가운데 카드 하나 · 설명과 고지는 위 · 「해 볼 수 있는 것」은 접기 — 가운데 카드 18/41(실제 로그인 12/18) · 설명 글 양식 위 10/19
//   cards     머리말 + 2×2 계정 카드(카드마다 한 줄 설명 + 들어가기) — 카드 격자 4/41 · 체험 고르기 카드 4/15
//   aside     넓은 설명 칸 + 좁은 체험 칸(오른쪽) — 좁은 체험 칸 사례 #13 #28(약~중간)
//   tabs      가운데 카드 · 고객사 탭 + 역할 버튼 둘 — 역할 탭 #10(약 — 한 번에 한 고객사만 보임)
//   table     머리말 + 표 4행(고객사 · 역할 · 할 수 있는 것 · 들어가기) — 표 2/15(모두 문서 페이지 · 약)
// 판정용이라 누르면 아무 데도 가지 않는다(실제 로그인 요청 없음)
import {
  Button,
  ButtonGroup,
  Columns,
  DataTable,
  Disclosure,
  FocusPage,
  ListPage,
  OverviewPage,
  Panel,
  PlainFrame,
  Prose,
  SectionHead,
  Split,
  Stack,
  Tabs,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"

export const LOGIN_LAYOUTS = [
  "stack",
  "grouped",
  "center",
  "cards",
  "aside",
  "tabs",
  "table",
] as const
export type LoginLayout = (typeof LOGIN_LAYOUTS)[number]

export const isLoginLayout = (v: string): v is LoginLayout =>
  (LOGIN_LAYOUTS as readonly string[]).includes(v)

const TENANTS = ["A", "B"] as const
const ROLES = [
  { id: "admin", name: "관리자", can: "수집 · 설정 · 멤버까지 바꿉니다" },
  { id: "viewer", name: "조회자", can: "보기 · 거르기 · 내보내기만 합니다" },
] as const

const ACCOUNTS = TENANTS.flatMap((t) =>
  ROLES.map((r) => ({
    id: `${t}-${r.id}`,
    tenant: `고객사 ${t}`,
    role: r.name,
    can: r.can,
    viewer: r.id === "viewer",
    label: `고객사 ${t} ${r.name}로 체험`,
  })),
)

function TryList() {
  return (
    <ul>
      {COPY.login.tryList.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  )
}

/** 데모 설명 전부 — 옆 칸 · 넓은 칸에 */
function About() {
  return (
    <Prose>
      <p>{COPY.login.aside}</p>
      <p>
        <strong>{COPY.login.tryTitle}</strong>
      </p>
      <TryList />
      <p>{COPY.login.disclosure}</p>
    </Prose>
  )
}

function Shared() {
  return (
    <Prose>
      <p>{COPY.login.shared}</p>
    </Prose>
  )
}

/** 고객사마다 작은 제목 + 관리자 · 조회자 한 줄 */
function GroupedButtons() {
  return (
    <>
      {TENANTS.map((t) => (
        <Stack key={t} gap="item">
          <SectionHead title={`고객사 ${t}`} level={2} />
          <ButtonGroup align="start" stackNarrow>
            {ROLES.map((r) => (
              <Button
                key={r.id}
                type="button"
                variant={r.id === "viewer" ? "secondary" : "primary"}
                aria-label={`고객사 ${t} ${r.name}로 체험`}
              >
                {r.name}로 체험
              </Button>
            ))}
          </ButtonGroup>
        </Stack>
      ))}
    </>
  )
}

function SplitLogin({ grouped }: { grouped: boolean }) {
  return (
    <FocusPage
      layout="split"
      header={{ title: COPY.login.title, description: COPY.login.description }}
      aside={{ label: COPY.login.asideLabel, children: <About /> }}
    >
      <Stack>
        {grouped ? (
          <GroupedButtons />
        ) : (
          ACCOUNTS.map((a) => (
            <Button
              key={a.id}
              type="button"
              fullWidth
              variant={a.viewer ? "secondary" : "primary"}
            >
              {a.label}
            </Button>
          ))
        )}
        <Shared />
      </Stack>
    </FocusPage>
  )
}

function CenterLogin() {
  return (
    <FocusPage
      header={{ title: COPY.login.title, description: COPY.login.aside }}
    >
      <Stack>
        <Prose>
          <p>{COPY.login.disclosure}</p>
        </Prose>
        <GroupedButtons />
        <Shared />
        <Disclosure title={COPY.login.tryTitle}>
          <Prose>
            <TryList />
          </Prose>
        </Disclosure>
      </Stack>
    </FocusPage>
  )
}

function CardsLogin() {
  return (
    <OverviewPage
      width="wide"
      header={{
        title: COPY.login.title,
        description: `${COPY.login.aside} ${COPY.login.disclosure}`,
      }}
    >
      <Columns count={2} kind="panel">
        {ACCOUNTS.map((a) => (
          <Panel
            key={a.id}
            title={`${a.tenant} · ${a.role}`}
            description={a.can}
            headingLevel={2}
          >
            <ButtonGroup align="start">
              <Button
                type="button"
                variant={a.viewer ? "secondary" : "primary"}
                aria-label={a.label}
              >
                들어가기
              </Button>
            </ButtonGroup>
          </Panel>
        ))}
      </Columns>
      <Shared />
      <Disclosure title={COPY.login.tryTitle}>
        <Prose>
          <TryList />
        </Prose>
      </Disclosure>
    </OverviewPage>
  )
}

function AsideLogin() {
  return (
    <OverviewPage
      width="page"
      header={{ title: COPY.login.title, description: COPY.login.description }}
    >
      <Split layout="aside" asideWidth={320}>
        <About />
        <Panel title="체험 계정 고르기" headingLevel={2}>
          <Stack>
            <GroupedButtons />
            <Shared />
          </Stack>
        </Panel>
      </Split>
    </OverviewPage>
  )
}

function TabsLogin() {
  return (
    <FocusPage
      header={{ title: COPY.login.title, description: COPY.login.aside }}
    >
      <Stack>
        <Tabs
          label="고객사"
          variant="underline"
          items={TENANTS.map((t) => ({
            id: t,
            label: `고객사 ${t}`,
            content: (
              <Stack>
                {ROLES.map((r) => (
                  <Stack key={r.id} gap="tight">
                    <Button
                      type="button"
                      fullWidth
                      variant={r.id === "viewer" ? "secondary" : "primary"}
                      aria-label={`고객사 ${t} ${r.name}로 체험`}
                    >
                      {r.name}로 체험
                    </Button>
                    <Prose>
                      <p>{r.can}</p>
                    </Prose>
                  </Stack>
                ))}
              </Stack>
            ),
          }))}
        />
        <Prose>
          <p>{COPY.login.disclosure}</p>
          <p>{COPY.login.shared}</p>
        </Prose>
      </Stack>
    </FocusPage>
  )
}

function TableLogin() {
  return (
    <ListPage
      width="page"
      header={{
        title: COPY.login.title,
        description: `${COPY.login.aside} ${COPY.login.disclosure}`,
      }}
    >
      <DataTable
        label="체험 계정"
        variant="flush"
        minWidth={560}
        rows={ACCOUNTS}
        columns={[
          {
            id: "tenant",
            label: "고객사",
            cell: (a) => a.tenant,
            isNowrap: true,
          },
          {
            id: "role",
            label: "역할",
            cell: (a) => a.role,
            isRowHeader: true,
            isNowrap: true,
          },
          { id: "can", label: "할 수 있는 것", cell: (a) => a.can },
          {
            id: "go",
            label: "",
            srLabel: "들어가기",
            pin: "end",
            cell: (a) => (
              <Button
                type="button"
                size="sm"
                variant={a.viewer ? "secondary" : "primary"}
                aria-label={a.label}
              >
                들어가기
              </Button>
            ),
          },
        ]}
      />
      <Shared />
      <Disclosure title={COPY.login.tryTitle}>
        <Prose>
          <TryList />
        </Prose>
      </Disclosure>
    </ListPage>
  )
}

export function LoginScreen({ layout }: { layout: LoginLayout }) {
  return (
    <PlainFrame>
      {layout === "stack" || layout === "grouped" ? (
        <SplitLogin grouped={layout === "grouped"} />
      ) : layout === "center" ? (
        <CenterLogin />
      ) : layout === "cards" ? (
        <CardsLogin />
      ) : layout === "aside" ? (
        <AsideLogin />
      ) : layout === "tabs" ? (
        <TabsLogin />
      ) : (
        <TableLogin />
      )}
    </PlainFrame>
  )
}
