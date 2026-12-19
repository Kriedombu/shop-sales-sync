// SC-8 알림 · 보고 설정 상태 견본(먼저 순서 8 · 8-H) — LAYOUT_PREVIEW=1일 때만. 실제 부품(NotifyView · loading)에 견본 데이터
// 주소 /layout-preview/settings/notify?state= 기본(웹훅 켜짐 · 못 보낸 2건) · none(웹훅 없음 — 모의 수신함 만들기) · off(웹훅 꺼짐)
// · dropped(버린 알림 있음) · long(긴 주소) · invalid(칸 오류 — 주소 꼴 · 범위) · saved(저장함) · failed(저장 실패)
// · made(모의 수신함 만듦) · make-error(만들지 못함) · error · loading · forbidden(조회자)
import Loading from "@/app/(app)/settings/notify/loading"
import {
  NotifyView,
  type NotifyInitial,
} from "@/app/(app)/settings/notify/notify-view"
import { COPY } from "@/app/copy"
import type { NotifySettings } from "@/lib/data/notifications-query"
import { LONG_URL, notifySample } from "../../notifications/samples"

const N = COPY.screens.notify

export default async function NotifyPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const { state = "" } = await searchParams
  if (state === "loading") return <Loading />
  if (state === "forbidden") return <NotifyView data="forbidden" />
  if (state === "error") return <NotifyView data={{ error: true }} />
  const data: NotifySettings =
    state === "none"
      ? { ...notifySample, webhook: null, pending: 0 }
      : state === "off"
        ? {
            ...notifySample,
            webhook: { ...notifySample.webhook!, enabled: false },
            pending: 0,
          }
        : state === "dropped"
          ? { ...notifySample, pending: 0, failed: 3 }
          : state === "long"
            ? { ...notifySample, webhook: { url: LONG_URL, enabled: true } }
            : state === "saved" || state === "made"
              ? { ...notifySample, pending: 0 }
              : notifySample
  const initial: NotifyInitial | undefined =
    state === "invalid"
      ? {
          url: "https://example.com/hook",
          errs: {
            "webhook.url": N.to.urlBad,
            "anomaly.pct": N.anomaly.pctRange(5, 500),
          },
        }
      : state === "saved"
        ? {
            notice: {
              tone: "success",
              title: N.saved,
              description: N.savedHelp,
            },
          }
        : state === "failed"
          ? {
              notice: {
                tone: "danger",
                title: N.saveError,
                description: N.saveErrorHelp,
              },
            }
          : state === "made"
            ? {
                notice: {
                  tone: "success",
                  title: N.to.made,
                  description: N.to.madeHelp,
                },
              }
            : state === "make-error"
              ? {
                  notice: {
                    tone: "danger",
                    title: N.to.makeError,
                    description: N.to.makeErrorHelp,
                  },
                }
              : undefined
  return <NotifyView data={data} initial={initial} />
}
