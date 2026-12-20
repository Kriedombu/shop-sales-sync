"use client"
// SC-6 다시 연결 — W8 시안 CredentialsSian(FormPage 두 열 · 오른쪽 도움말 · 단계 표시 맨 위 · 「시험 연결」 결과 줄 · 시험이 맞아야 저장)
// 저장 단추는 넣은 값 그대로 시험이 맞았을 때만 켜짐(값을 바꾸면 다시 시험) — 까닭은 단추 아래 보이는 글(kui disabledReason)
// 도움말 칸의 「비밀 다시 만들기」는 모의 판매자 센터를 대신 누름(협업 J-26) — 새 비밀을 칸에 채우고 한 번만 보임
// 조회자: 칸 · 단추 비활성 + 「관리자만 할 수 있습니다」
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  Button,
  ButtonLink,
  ConfirmDialog,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  FormPage,
  FormSection,
  PasswordField,
  Prose,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  Stepper,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import { newSecret, reconnect, testConn } from "../../actions"

const C = COPY.screens.connections
const R = C.reconnect
const D = C.detail

export type ReconnectConn = {
  id: string
  name: string
  sourceName: string
  file: boolean
  clientId: string
}

type Test = "ok" | "auth" | "unreachable" | null
/** 상태 견본(layout-preview)이 그리는 처음 상태 — 시험 결과 · 새 비밀 · 저장 실패 */
export type ReconnectInitial = {
  secret?: string
  test?: Exclude<Test, null>
  rotated?: boolean
  formError?: string
}
type Errs = { clientId?: string; secret?: string }
type StepState = "done" | "now" | "error" | "todo"

export function ReconnectView({
  viewer,
  conn,
  initial,
}: {
  viewer: boolean
  conn: ReconnectConn | null | { error: true }
  initial?: ReconnectInitial
}) {
  const router = useRouter()
  if (conn === null)
    return (
      <FormPage layout="one" header={{ title: D.title }}>
        <EmptyState
          variant="card"
          title={D.notFound}
          description={D.notFoundHelp}
          level={2}
          actions={
            <ButtonLink href="/connections" variant="outline">
              {D.toList}
            </ButtonLink>
          }
        />
      </FormPage>
    )
  if ("error" in conn)
    return (
      <FormPage layout="one" header={{ title: D.title }}>
        <ErrorState
          variant="block"
          title={D.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </FormPage>
    )
  if (conn.file)
    return (
      <FormPage layout="one" header={{ title: R.title(conn.name) }}>
        <EmptyState
          variant="card"
          title={R.file}
          description={R.fileHelp}
          level={2}
          actions={
            <ButtonLink href={`/connections/${conn.id}`} variant="outline">
              {R.cancel}
            </ButtonLink>
          }
        />
      </FormPage>
    )
  return <ReconnectForm viewer={viewer} conn={conn} initial={initial} />
}

function ReconnectForm({
  viewer,
  conn,
  initial = {},
}: {
  viewer: boolean
  conn: ReconnectConn
  initial?: ReconnectInitial
}) {
  const router = useRouter()
  const base = `/connections/${conn.id}`
  const [clientId, setClientId] = useState(conn.clientId)
  const [secret, setSecret] = useState(initial.secret ?? "")
  const [errs, setErrs] = useState<Errs>(
    initial.test === "auth" ? { secret: R.auth(conn.sourceName) } : {},
  )
  const [test, setTest] = useState<Test>(initial.test ?? null)
  /** 시험이 맞은 값 — 값을 바꾸면 저장이 다시 꺼짐 */
  const [tested, setTested] = useState<string | null>(
    initial.test === "ok"
      ? `${conn.clientId.trim()}\n${(initial.secret ?? "").trim()}`
      : null,
  )
  const [formError, setFormError] = useState<string | null>(
    initial.formError ?? null,
  )
  const [rotated, setRotated] = useState(initial.rotated ?? false)
  const [testing, startTest] = useTransition()
  const [saving, startSave] = useTransition()
  const [rotateOpen, setRotateOpen] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [rotateError, setRotateError] = useState<{
    title: string
    detail: string
  } | null>(null)

  const key = `${clientId.trim()}\n${secret.trim()}`
  const ready = test === "ok" && tested === key
  const login = (code: string) => {
    if (code === "UNAUTHENTICATED")
      router.push(`/login?next=${encodeURIComponent(`${base}/reconnect`)}`)
  }

  const check = (): Errs => {
    const e: Errs = {}
    for (const [f, v] of [
      ["clientId", clientId],
      ["secret", secret],
    ] as const) {
      if (v.trim() === "") e[f] = R.required
      else if (v.length > 200) e[f] = R.tooLong
    }
    return e
  }

  const runTest = () =>
    startTest(async () => {
      const e = check()
      setErrs(e)
      setFormError(null)
      if (e.clientId || e.secret) return
      const r = await testConn({ accountId: conn.id, clientId, secret })
      if (!r.ok) {
        login(r.code)
        setTest(null)
        setFormError(r.message)
        return
      }
      if (r.data.ok) {
        setTest("ok")
        setTested(key)
        return
      }
      setTested(null)
      setTest(r.data.error === "auth" ? "auth" : "unreachable")
      if (r.data.error === "auth") setErrs({ secret: R.auth(conn.sourceName) })
    })

  const save = () =>
    startSave(async () => {
      if (!ready) return
      const r = await reconnect({ accountId: conn.id, clientId, secret })
      if (r.ok) {
        router.push(`${base}?done=reconnected&requeued=${r.data.requeued}`)
        return
      }
      login(r.code)
      if ((r as { reason?: string }).reason === "auth") {
        setTest("auth")
        setTested(null)
        setErrs({ secret: R.auth(conn.sourceName) })
        return
      }
      setFormError(r.message)
    })

  const rotate = async () => {
    setRotating(true)
    const r = await newSecret({ accountId: conn.id }).finally(() =>
      setRotating(false),
    )
    if (!r.ok) {
      login(r.code)
      setRotateError({ title: R.rotateError, detail: r.message })
      return
    }
    setRotateError(null)
    setRotateOpen(false)
    setClientId(r.data.clientId)
    setSecret(r.data.secret)
    setErrs({})
    setTest(null)
    setTested(null)
    setRotated(true)
  }

  const step = (i: number): StepState => {
    if (ready) return i < 2 ? "done" : "now"
    if (i === 0) return test === "auth" ? "done" : "now"
    if (i === 1) return test === "auth" ? "error" : "todo"
    return "todo"
  }

  const notice = viewer ? (
    <Alert
      tone="info"
      title={C.viewer.title}
      description={C.viewer.description(D.viewerWhat)}
    />
  ) : formError ? (
    <Alert
      tone="danger"
      title={R.saveError}
      description={formError}
      live="alert"
    />
  ) : rotated ? (
    <Alert
      tone="info"
      title={R.rotated}
      description={R.rotatedHelp}
      live="status"
    />
  ) : undefined

  return (
    <>
      <form
        aria-label={R.title(conn.name)}
        method="post"
        onSubmit={(e) => {
          e.preventDefault()
          if (!viewer) save()
        }}
      >
        <FormPage
          header={{ title: R.title(conn.name), description: R.description }}
          {...(viewer
            ? {}
            : {
                primaryAction: {
                  label: R.save,
                  onPress: save,
                  isPending: saving,
                  ...(ready
                    ? {}
                    : { isDisabled: true, disabledReason: R.testFirst }),
                },
              })}
          secondaryActions={[{ label: R.cancel, href: base }]}
          notice={notice}
          aside={
            <Stack gap="item">
              <SectionHead title={R.help.title} level={2} />
              <DetailList
                items={[
                  { label: R.clientId, value: R.help.clientId },
                  { label: R.secret, value: R.help.secret },
                ]}
              />
              <Prose>
                <p>{R.help.mock}</p>
              </Prose>
              <span>
                <Button
                  variant="outline"
                  isDisabled={viewer}
                  onPress={() => setRotateOpen(true)}
                >
                  {R.rotate}
                </Button>
              </span>
            </Stack>
          }
        >
          <Stepper
            label={R.steps.label}
            steps={[R.steps.cred, R.steps.test, R.steps.save].map(
              (label, i) => ({
                id: String(i),
                label,
                state: step(i),
              }),
            )}
          />
          <FormSection title={R.section} description={R.sectionHelp}>
            <Field
              label={R.clientId}
              value={clientId}
              onChange={(v) => {
                setClientId(v)
                setErrs((e) => ({ ...e, clientId: undefined }))
                setFormError(null)
              }}
              isRequired
              isDisabled={viewer}
              {...(errs.clientId
                ? { isInvalid: true, errorMessage: errs.clientId }
                : {})}
            />
            <PasswordField
              label={R.secret}
              autoComplete="new-password"
              value={secret}
              onChange={(v) => {
                setSecret(v)
                setErrs((e) => ({ ...e, secret: undefined }))
                setFormError(null)
                if (test === "auth") setTest(null)
              }}
              isRequired
              isDisabled={viewer}
              {...(errs.secret
                ? { isInvalid: true, errorMessage: errs.secret }
                : {})}
            />
            <span>
              <Button
                variant="outline"
                isDisabled={viewer}
                isPending={testing}
                onPress={runTest}
              >
                {R.test}
              </Button>
            </span>
            {ready ? (
              <Alert
                tone="success"
                title={R.testOk}
                description={R.testOkHelp}
                live="status"
              />
            ) : test === "unreachable" ? (
              <Alert
                tone="danger"
                title={R.unreachable}
                description={R.unreachableHelp}
                live="alert"
              />
            ) : null}
          </FormSection>
        </FormPage>
      </form>
      <ConfirmDialog
        isOpen={rotateOpen}
        onOpenChange={(o) => {
          if (!o) {
            setRotateError(null)
            setRotateOpen(false)
          }
        }}
        title={R.rotateTitle}
        tone="danger"
        action={R.rotate}
        pendingLabel={R.rotating}
        isPending={rotating}
        cancel={COPY.screens.collect.cancelText}
        error={rotateError}
        onConfirm={() => void rotate()}
        notes={R.rotateNotes}
      >
        {R.rotateBody(conn.sourceName)}
      </ConfirmDialog>
    </>
  )
}

/** 불러오는 중(loading.tsx) */
export function ReconnectLoading() {
  return (
    <FormPage layout="one" header={{ title: D.title }}>
      <SkeletonGroup label={D.loading}>
        <Stack>
          <Skeleton shape="line" width="40%" />
          <Skeleton lines={5} />
        </Stack>
      </SkeletonGroup>
    </FormPage>
  )
}
