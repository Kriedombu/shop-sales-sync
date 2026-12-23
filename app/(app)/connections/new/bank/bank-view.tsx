"use client"
// SC-6.7 통장 연결 — 고른 시안 W13(app/design/sian/screens/w13-bank.tsx). 모양은 W8 연결 추가 흐름 그대로(곳 타일 격자 · 단계 표시 맨 위)
// ② 은행 고르기(검색 · 은행 타일 — 상표 대신 끝 글자 원 Avatar) → ③ 빠른조회 로그인(가운데 창 FormDialog — 열면 모의 곳이 새 비밀을 주어 칸을 채움)
// → ④ 계좌 · 시작일(FormPage + 옆 「무엇을 받습니까」) → 「연결」 → 연결 목록(새로 받는 은행 줄)
// 자격 증명은 이 화면 메모리에만 둔다(주소 · 저장소에 넣지 않음) — 새로 고치면 은행 고르기부터
// 조회자: 고르기 · 보기만(인증 창이 열리지 않음 · 「관리자만」 띠)
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import {
  Alert,
  Avatar,
  CheckboxGroup,
  DateField,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  FormDialog,
  FormPage,
  LinkCard,
  LinkTiles,
  PasswordField,
  Prose,
  SearchField,
  SectionHead,
  Stack,
  Stepper,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { overlayInUrl } from "@/lib/client/url-overlay"
import { addDays } from "@/lib/collect/time.mjs"
import {
  checkBank,
  connectBankAccount,
  newSecret,
} from "@/app/(app)/client-actions"

const C = COPY.screens.connections
const A = C.addFlow
const B = A.bank
const BANK = B.banks[0].name
/** 시작일 — 오늘부터 이 날 수 전까지(lib/ops/sources.ts BANK_FROM_MAX_DAYS) */
const FROM_DAYS = 90

type StepState = "done" | "now" | "error" | "todo"
const steps = (now: number, error = false) =>
  B.steps.map((label, i) => ({
    id: String(i),
    label,
    state: (i < now
      ? "done"
      : i === now
        ? error
          ? "error"
          : "now"
        : "todo") as StepState,
    ...(i === 0 ? { href: "/connections/new" } : {}),
  }))

export type Account = { id: string; nickname: string; masked: string }
type Cred = { clientId: string; secret: string }

/** 견본 쪽만(app/layout-preview/connections/new/bank) — 누른 뒤의 모습을 연 채로 그린다 */
export type BankSample = {
  /** 은행 찾기 칸에 넣은 글 */
  query?: string
  /** 인증이 풀려 은행 고르기로 돌아옴 */
  lost?: boolean
  /** ③ 로그인 창(?step=auth와 함께) — 새 비밀을 받는 중 · 칸이 참 · 인증하는 중 · 인증 실패 · 닿지 못함 */
  auth?: "filling" | "filled" | "pending" | "rejected" | "unreachable"
  /** ④ 계좌 · 기간 */
  accounts?: {
    items: Account[]
    picked?: string[]
    errors?: { accounts?: boolean; from?: boolean }
    failed?: string
    pending?: boolean
  }
}

const SAMPLE_CRED: Cred = { clientId: "demo-bank-k", secret: "demo-secret" }

const viewerNotice = (
  <Alert
    tone="info"
    title={C.viewer.title}
    description={C.viewer.description(C.viewerList)}
  />
)

export function BankView({
  viewer,
  accountId,
  today,
  auth,
  unavailable,
  sample,
}: {
  viewer: boolean
  accountId: string | null | { error: true }
  today: string
  /** 주소 ?step=auth — 인증 창을 연 채로 */
  auth: boolean
  unavailable: boolean
  /** 견본 쪽만 */
  sample?: BankSample
}) {
  const router = useRouter()
  const path = usePathname()
  const [q, setQ] = useState(sample?.query ?? "")
  const [cred, setCred] = useState<Cred | null>(
    sample?.accounts ? SAMPLE_CRED : null,
  )
  const [accounts, setAccounts] = useState<Account[] | null>(
    sample?.accounts?.items ?? null,
  )
  const [lost, setLost] = useState(!!sample?.lost)
  const id = typeof accountId === "string" ? accountId : null

  if (cred && accounts && id)
    return (
      <AccountsStep
        cred={cred}
        accounts={accounts}
        today={today}
        {...(sample?.accounts ? { sample: sample.accounts } : {})}
        onLost={() => {
          setCred(null)
          setAccounts(null)
          setLost(true)
        }}
        onBack={() => {
          setCred(null)
          setAccounts(null)
        }}
      />
    )

  const list = B.banks.filter((b) =>
    b.name.toLowerCase().includes(q.trim().toLowerCase()),
  )
  const notice = viewer ? (
    viewerNotice
  ) : lost ? (
    <Alert tone="warning" title={B.accounts.authLost} />
  ) : unavailable ? (
    <Alert
      tone="info"
      title={B.unavailable.title}
      description={B.unavailable.description}
    />
  ) : accountId === null ? (
    <Alert
      tone="warning"
      title={B.noAccount.title}
      description={B.noAccount.description}
    />
  ) : undefined
  return (
    <>
      <FormPage
        layout="one"
        width="wide"
        header={{ title: B.title, description: B.description }}
        secondaryActions={[{ label: A.back, href: "/connections/new" }]}
        {...(notice ? { notice } : {})}
      >
        <Stepper label={A.steps.label} steps={steps(1)} />
        {typeof accountId === "object" && accountId !== null ? (
          <ErrorState
            variant="block"
            title={A.error}
            description={COPY.screens.settings.errorHelp}
            onRetry={() => router.refresh()}
            live
          />
        ) : (
          <Stack gap="card">
            <SearchField
              label={B.search}
              placeholder={B.searchPlaceholder}
              value={q}
              isInstant
              onSearch={(v) => setQ(v)}
            />
            {list.length === 0 ? (
              <EmptyState variant="line" title={B.none} />
            ) : (
              <LinkTiles aria-label={B.tiles}>
                {list.map((b) => (
                  <LinkCard
                    key={b.id}
                    layout="tile"
                    href={
                      b.demo ? `${path}?step=auth` : `${path}?unavailable=1`
                    }
                    icon={<Avatar name={b.id.toUpperCase()} size="sm" />}
                    title={b.name}
                    description={b.demo ? B.demo : B.notDemo}
                  />
                ))}
              </LinkTiles>
            )}
          </Stack>
        )}
      </FormPage>
      {auth && !viewer && id ? (
        <AuthDialog
          accountId={id}
          {...(sample?.auth ? { sample: sample.auth } : {})}
          onClose={() =>
            overlayInUrl(path, "step", "auth") &&
            router.replace(path, { scroll: false })
          }
          onPassed={(c, items) => {
            setLost(false)
            setCred(c)
            setAccounts(items)
            router.replace(path, { scroll: false })
          }}
        />
      ) : null}
    </>
  )
}

/** ③ 빠른조회 로그인 — 열면 모의 곳이 새 비밀을 주어 칸을 채움(협업 J-26 · 다시 연결의 「비밀 다시 만들기」와 같은 길) */
function AuthDialog({
  accountId,
  onClose,
  onPassed,
  sample,
}: {
  accountId: string
  onClose: () => void
  onPassed: (c: Cred, items: Account[]) => void
  sample?: BankSample["auth"]
}) {
  const filled = sample !== undefined && sample !== "filling"
  const [clientId, setClientId] = useState(filled ? SAMPLE_CRED.clientId : "")
  const [secret, setSecret] = useState(filled ? SAMPLE_CRED.secret : "")
  const [bizNo, setBizNo] = useState<string>(B.auth.bizNoValue)
  const [filling, setFilling] = useState(!filled)
  const [pending, setPending] = useState(sample === "pending")
  const [rejected, setRejected] = useState(sample === "rejected")
  const [error, setError] = useState<{ title: string; detail: string } | null>(
    sample === "rejected"
      ? B.auth.rejected
      : sample === "unreachable"
        ? B.auth.unreachable
        : null,
  )
  const asked = useRef(sample !== undefined)
  useEffect(() => {
    // 창이 열릴 때 한 번 — 데모 시드 값(새 비밀)으로 칸을 채움(견본은 부르지 않음)
    if (asked.current) return
    asked.current = true
    void newSecret({ accountId })
      .then((r) => {
        if (r.ok) {
          setClientId(r.data.clientId)
          setSecret(r.data.secret)
        } else setError({ title: B.auth.unreachable.title, detail: r.message })
      })
      .finally(() => setFilling(false))
  }, [accountId])

  const submit = async () => {
    if (!clientId.trim() || !secret.trim() || !bizNo.trim()) {
      setError({ title: B.auth.rejected.title, detail: B.auth.required })
      throw new Error("required")
    }
    setPending(true)
    setError(null)
    setRejected(false)
    try {
      const r = await checkBank({ clientId, secret })
      if (!r.ok) {
        const reason = (r as { reason?: string }).reason
        if (reason === "auth") {
          setRejected(true)
          setError(B.auth.rejected)
        } else setError(B.auth.unreachable)
        throw new Error(r.code)
      }
      onPassed({ clientId, secret }, r.data.items)
    } finally {
      setPending(false)
    }
  }

  return (
    <FormDialog
      isOpen
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={B.auth.title(BANK)}
      submitLabel={B.auth.submit}
      cancel={B.auth.cancel}
      pendingLabel={B.auth.pending}
      isPending={pending || filling}
      error={error}
      onSubmit={submit}
    >
      <Stack gap="item">
        <Field
          label={B.auth.id}
          value={clientId}
          onChange={setClientId}
          isRequired
          {...(filling ? { description: B.auth.filling } : {})}
        />
        <PasswordField
          label={B.auth.password}
          autoComplete="current-password"
          value={secret}
          onChange={setSecret}
          isRequired
          {...(rejected ? { isInvalid: true } : {})}
        />
        <Field
          label={B.auth.bizNo}
          value={bizNo}
          onChange={setBizNo}
          description={B.auth.seed}
          isRequired
        />
        <Prose>
          <p>
            <small>{B.auth.note}</small>
          </p>
        </Prose>
      </Stack>
    </FormDialog>
  )
}

/** ④ 계좌 · 시작일 → 「연결」 → 연결 목록 */
function AccountsStep({
  cred,
  accounts,
  today,
  onLost,
  onBack,
  sample,
}: {
  cred: Cred
  accounts: Account[]
  today: string
  onLost: () => void
  onBack: () => void
  sample?: BankSample["accounts"]
}) {
  const router = useRouter()
  const min = addDays(today, -(FROM_DAYS - 1))
  const [picked, setPicked] = useState<string[]>(
    sample?.picked ?? (accounts[0] ? [accounts[0].id] : []),
  )
  const [from, setFrom] = useState(min)
  const [errs, setErrs] = useState<{ accounts?: boolean; from?: boolean }>(
    sample?.errors ?? {},
  )
  const [failed, setFailed] = useState<string | null>(sample?.failed ?? null)
  const [pending, setPending] = useState(!!sample?.pending)

  const submit = async () => {
    const e = {
      ...(picked.length === 0 ? { accounts: true } : {}),
      ...(!from || from < min || from > today ? { from: true } : {}),
    }
    setErrs(e)
    if (e.accounts || e.from) return
    setPending(true)
    setFailed(null)
    try {
      const r = await connectBankAccount({ ...cred, accounts: picked, from })
      if (r.ok) {
        // 새 통장 줄이 맨 위에 보이게 종류 「은행 통장」으로 거른 목록(시안 W13 통장 줄 — 브랜드 없는 계정은 전체 목록 끝)
        router.push("/connections?kind=bank")
        return
      }
      const reason = (r as { reason?: string }).reason
      if (reason === "auth") return onLost()
      const fields =
        (r as { errors?: { field: string; code: string }[] }).errors ?? []
      if (fields.length)
        setErrs({
          accounts: fields.some((f) => f.field === "accounts"),
          from: fields.some((f) => f.field === "from"),
        })
      setFailed(r.code === "CONFLICT" ? r.message : B.accounts.failedHelp)
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      aria-label={B.accounts.title(BANK)}
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <FormPage
        header={{
          title: B.accounts.title(BANK),
          description: B.accounts.description,
        }}
        primaryAction={{
          label: B.accounts.submit,
          type: "submit",
          ...(pending ? { isPending: true } : {}),
          ...(accounts.length === 0 ? { isDisabled: true } : {}),
        }}
        secondaryActions={[{ label: B.accounts.back, onPress: onBack }]}
        aside={
          <Stack gap="item">
            <SectionHead title={B.accounts.aside} level={2} />
            <DetailList
              items={[
                { label: B.accounts.gets, value: B.accounts.getsValue },
                { label: B.accounts.notGets, value: B.accounts.notGetsValue },
                { label: B.accounts.every, value: B.accounts.everyValue },
              ]}
            />
          </Stack>
        }
        {...(failed
          ? {
              notice: (
                <Alert
                  tone="danger"
                  title={B.accounts.failed}
                  description={failed}
                />
              ),
            }
          : {})}
      >
        <Stepper label={A.steps.label} steps={steps(3, !!errs.accounts)} />
        {accounts.length === 0 ? (
          <EmptyState
            variant="line"
            title={B.accounts.none}
            description={B.accounts.noneHelp}
          />
        ) : (
          <CheckboxGroup
            label={B.accounts.label}
            isRequired
            options={accounts.map((a) => ({
              value: a.id,
              label: a.nickname,
              help: a.masked,
            }))}
            value={picked}
            onChange={(v) => {
              setPicked(v)
              setErrs((x) => ({ ...x, accounts: false }))
            }}
            {...(errs.accounts ? { errorMessage: B.accounts.required } : {})}
          />
        )}
        <DateField
          label={B.accounts.from}
          isRequired
          value={from}
          onChange={(v) => {
            setFrom(v)
            setErrs((x) => ({ ...x, from: false }))
          }}
          minValue={min}
          maxValue={today}
          description={B.accounts.fromHelp(FROM_DAYS)}
          {...(errs.from
            ? { errorMessage: B.accounts.fromRange(FROM_DAYS) }
            : {})}
        />
      </FormPage>
    </form>
  )
}
