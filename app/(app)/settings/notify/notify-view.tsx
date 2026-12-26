"use client"
// SC-8 알림 · 보고 설정 — W8 시안 NotifySian(FormPage 한 열 · 받는 곳 / 끝내 실패 · 저절로 멈춤 / 정기 보고 / 이상 감지 · 「저장」 하나)
// 시안과 다른 것(docs/design/시안.md 8-H): 실패 스위치 둘(끝내 실패 · 저절로 멈춤 — 규칙이 따로) · 보고 시각 고르기(시안은 09:00 고정 글) ·
// 이상 감지 지표는 쓰기 층 셋(매출 · 광고비 · 광고 대비 매출)과 5-500% · 「모의 수신함 만들기」는 웹훅이 있어도 보임(주소를 새로 받기)
// 조회자: 이 화면은 관리자만(알림함은 조회자도 봄)
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import {
  Alert,
  AmountInput,
  Button,
  ButtonLink,
  CheckboxGroup,
  CopyButton,
  DetailList,
  ErrorState,
  ErrorSummary,
  Field,
  FormPage,
  FormSection,
  Row,
  Select,
  Stack,
  Switch,
} from "kriedombu-ui"
import { COPY } from "@/app/copy"
import type { NotifySettings } from "@/lib/data/notifications-query"
import { makeInbox, saveNotify } from "@/app/(app)/client-actions"

const N = COPY.screens.notify
const PCT = { min: 5, max: 500 } as const
/** 범위 안 정수(서버 검사 lib/notify/settings.ts isInt와 같은 규칙) */
const inRange = (v: number, r: { min: number; max: number }) =>
  Number.isInteger(v) && v >= r.min && v <= r.max
const HOURS = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: N.report.hourOption(h),
}))
const METRICS = (["sales", "ad_cost", "roas"] as const).map((m) => ({
  value: m,
  label: N.anomaly.metrics[m] as string,
}))
/** 칸 → 화면 id(ErrorSummary가 그 칸으로 감) */
const FIELD_ID: Record<string, string> = {
  "webhook.url": "notify-url",
  "anomaly.pct": "notify-pct",
  "anomaly.metric": "notify-metric",
  "daily.hour": "notify-daily-hour",
  "weekly.hour": "notify-weekly-hour",
}
const FIELD_LABEL: Record<string, string> = {
  "webhook.url": N.to.url,
  "anomaly.pct": N.anomaly.pct,
  "anomaly.metric": N.anomaly.metric,
  "daily.hour": N.report.dailyHour,
  "weekly.hour": N.report.weeklyHour,
}

/** 받는 주소(/mock/inbox/<키>) → 보는 화면(/mock-inbox/<키>) — 꼴이 다르면 없음 */
const viewHref = (u: string) => {
  const m = /\/mock\/inbox\/([A-Za-z0-9_-]+)$/.exec(u.trim())
  return m ? `/mock-inbox/${m[1]}` : null
}

type Notice = {
  tone: "success" | "danger"
  title: string
  description?: string
}
type Errs = Record<string, string>

export type NotifyData = NotifySettings | { error: true } | "forbidden"
/** 상태 견본(layout-preview)이 그리는 처음 상태 */
export type NotifyInitial = { errs?: Errs; notice?: Notice; url?: string }

function why(field: string, code: string): string {
  if (field === "webhook.url")
    return code === "required" ? N.to.urlRequired : N.to.urlBad
  if (field === "anomaly.pct") return N.anomaly.pctRange(PCT.min, PCT.max)
  return COPY.error.invalid
}

export function NotifyView({
  data,
  initial,
}: {
  data: NotifyData
  initial?: NotifyInitial
}) {
  const router = useRouter()
  if (data === "forbidden")
    return (
      <FormPage layout="one" header={{ title: N.title }}>
        <Alert
          tone="info"
          title={N.forbidden.title}
          description={N.forbidden.description}
        />
      </FormPage>
    )
  if ("error" in data)
    return (
      <FormPage layout="one" header={{ title: N.title }}>
        <ErrorState
          variant="block"
          title={N.error}
          description={COPY.screens.settings.errorHelp}
          onRetry={() => router.refresh()}
          live
        />
      </FormPage>
    )
  return <NotifyForm data={data} initial={initial} />
}

function NotifyForm({
  data,
  initial = {},
}: {
  data: NotifySettings
  initial?: NotifyInitial
}) {
  const router = useRouter()
  const [failure, setFailure] = useState(data.failure)
  const [autoPaused, setAutoPaused] = useState(data.autoPaused)
  const [recon, setRecon] = useState(data.recon)
  const [reports, setReports] = useState<string[]>(
    [
      data.daily.enabled ? "daily" : null,
      data.weekly.enabled ? "weekly" : null,
    ].filter((x): x is string => x !== null),
  )
  const [dailyHour, setDailyHour] = useState(data.daily.hour)
  const [weeklyHour, setWeeklyHour] = useState(data.weekly.hour)
  const [anomalyOn, setAnomalyOn] = useState(data.anomaly.enabled)
  const [metric, setMetric] = useState<string>(data.anomaly.metric)
  const [pct, setPct] = useState(data.anomaly.pct)
  const [hookOn, setHookOn] = useState(data.webhook?.enabled ?? false)
  const [url, setUrl] = useState(initial.url ?? data.webhook?.url ?? "")
  const [errs, setErrs] = useState<Errs>(initial.errs ?? {})
  const [notice, setNotice] = useState<Notice | null>(initial.notice ?? null)
  const [saving, startSave] = useTransition()
  const [making, startMake] = useTransition()

  const clear = (field: string) =>
    setErrs((e) => {
      if (!(field in e)) return e
      return Object.fromEntries(Object.entries(e).filter(([k]) => k !== field))
    })

  const save = () =>
    startSave(async () => {
      setNotice(null)
      const r = await saveNotify({
        failure,
        autoPaused,
        recon,
        anomaly: { enabled: anomalyOn, metric, pct },
        daily: { enabled: reports.includes("daily"), hour: dailyHour },
        weekly: { enabled: reports.includes("weekly"), hour: weeklyHour },
        webhook: { enabled: hookOn, url },
      })
      if (r.ok) {
        setErrs({})
        setNotice({ tone: "success", title: N.saved, description: N.savedHelp })
        router.refresh()
        return
      }
      const fe = (r as { errors?: { field: string; code: string }[] }).errors
      if (fe?.length) {
        setErrs(
          Object.fromEntries(fe.map((e) => [e.field, why(e.field, e.code)])),
        )
        return
      }
      setNotice({
        tone: "danger",
        title: N.saveError,
        description: N.saveErrorHelp,
      })
    })

  const make = () =>
    startMake(async () => {
      setNotice(null)
      const r = await makeInbox()
      if (r.ok) {
        setUrl(r.data.url)
        setHookOn(true)
        clear("webhook.url")
        setNotice({
          tone: "success",
          title: N.to.made,
          description: N.to.madeHelp,
        })
        router.refresh()
        return
      }
      setNotice({
        tone: "danger",
        title: N.to.makeError,
        description: r.message,
      })
    })

  const bad = Object.entries(errs).map(([field, message]) => ({
    key: field,
    label: FIELD_LABEL[field] ?? field,
    message,
    href: `#${FIELD_ID[field] ?? "notify-form"}`,
  }))
  const hasHook = data.webhook !== null || url !== ""
  const metricLabel = N.anomaly.metrics[metric] ?? metric

  return (
    <form
      id="notify-form"
      aria-label={N.formLabel}
      method="post"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <FormPage
        layout="one"
        header={{ title: N.title, description: N.description }}
        primaryAction={{ label: N.save, type: "submit", isPending: saving }}
        notice={
          bad.length > 0 ? (
            <ErrorSummary title={N.bad(bad.length)} items={bad} />
          ) : notice ? (
            <Alert
              tone={notice.tone}
              title={notice.title}
              description={notice.description}
              live={notice.tone === "danger" ? "alert" : "status"}
            />
          ) : undefined
        }
      >
        <FormSection title={N.to.title} description={N.to.description}>
          <Switch
            isSelected={hookOn}
            onChange={(v) => {
              setHookOn(v)
              clear("webhook.url")
            }}
            isDisabled={!hasHook}
            description={
              !hasHook
                ? N.to.webhookNone
                : hookOn
                  ? N.to.webhookOn
                  : N.to.webhookOff
            }
          >
            {N.to.webhook}
          </Switch>
          {hasHook ? (
            <Stack gap="item">
              <Field
                id="notify-url"
                label={N.to.url}
                value={url}
                onChange={(v) => {
                  setUrl(v)
                  clear("webhook.url")
                }}
                description={N.to.urlHelp}
                errorMessage={errs["webhook.url"]}
                inputMode="url"
                autoComplete="off"
              />
              <Row gap="item">
                <CopyButton value={url} label={N.to.copy} />
                {viewHref(url) ? (
                  <ButtonLink variant="ghost" href={viewHref(url)!}>
                    {N.to.open}
                  </ButtonLink>
                ) : null}
                <Button variant="outline" onPress={make} isPending={making}>
                  {N.to.make}
                </Button>
              </Row>
              {data.pending > 0 ? (
                <Alert
                  tone="warning"
                  title={N.to.pending(data.pending)}
                  description={N.to.pendingHelp}
                />
              ) : null}
              {data.failed > 0 ? (
                <Alert tone="danger" title={N.to.failed(data.failed)} />
              ) : null}
            </Stack>
          ) : (
            <span>
              <Button variant="outline" onPress={make} isPending={making}>
                {N.to.make}
              </Button>
            </span>
          )}
        </FormSection>
        <FormSection title={N.fail.title}>
          <Switch
            isSelected={failure}
            onChange={setFailure}
            description={N.fail.failureHelp}
          >
            {N.fail.failure}
          </Switch>
          <Switch
            isSelected={autoPaused}
            onChange={setAutoPaused}
            description={N.fail.autoPausedHelp}
          >
            {N.fail.autoPaused}
          </Switch>
          <Switch
            isSelected={recon}
            onChange={setRecon}
            description={N.fail.reconHelp}
          >
            {N.fail.recon}
          </Switch>
        </FormSection>
        <FormSection title={N.report.title} description={N.report.description}>
          <CheckboxGroup
            label={N.report.label}
            options={[
              { value: "daily", label: N.report.daily(dailyHour) },
              { value: "weekly", label: N.report.weekly(weeklyHour) },
            ]}
            value={reports}
            onChange={setReports}
          />
          <Row gap="item">
            <Select
              id="notify-daily-hour"
              label={N.report.dailyHour}
              options={HOURS}
              value={String(dailyHour)}
              onChange={(v) => v !== null && setDailyHour(Number(v))}
              errorMessage={errs["daily.hour"]}
              width="fit"
            />
            <Select
              id="notify-weekly-hour"
              label={N.report.weeklyHour}
              options={HOURS}
              value={String(weeklyHour)}
              onChange={(v) => v !== null && setWeeklyHour(Number(v))}
              errorMessage={errs["weekly.hour"]}
              width="fit"
            />
          </Row>
        </FormSection>
        <FormSection
          title={N.anomaly.title}
          description={N.anomaly.description}
        >
          <Switch isSelected={anomalyOn} onChange={setAnomalyOn}>
            {N.anomaly.toggle}
          </Switch>
          <Stack gap="item">
            <Select
              id="notify-metric"
              label={N.anomaly.metric}
              options={METRICS}
              value={metric}
              onChange={(v) => {
                if (v !== null) setMetric(v)
                clear("anomaly.metric")
              }}
              errorMessage={errs["anomaly.metric"]}
              width="fit"
            />
            {/* 퍼센트는 자유로운 수 — QuantityField는 주문 수량 부품이라 고침 글이 「주문 수량 · 묶음」(블랙박스 10회차 · R-369) */}
            <AmountInput
              id="notify-pct"
              label={N.anomaly.pct}
              unit={COPY.unit.pct}
              width="quarter"
              value={Number.isNaN(pct) ? null : pct}
              onChange={(v) => {
                setPct(v ?? NaN)
                clear("anomaly.pct")
              }}
              onBlur={() => {
                if (!inRange(pct, PCT))
                  setErrs((e) => ({
                    ...e,
                    "anomaly.pct": N.anomaly.pctRange(PCT.min, PCT.max),
                  }))
              }}
              errorMessage={errs["anomaly.pct"]}
            />
          </Stack>
          <DetailList
            items={[
              {
                label: N.anomaly.now,
                value: N.anomaly.nowValue(metricLabel, pct, anomalyOn),
              },
            ]}
          />
        </FormSection>
      </FormPage>
    </form>
  )
}

/** 불러오는 중(loading.tsx) */
export function NotifyLoading() {
  return (
    <FormPage
      layout="one"
      header={{ title: N.title, description: N.description }}
      loading={{ label: N.loading }}
    >
      {null}
    </FormPage>
  )
}
