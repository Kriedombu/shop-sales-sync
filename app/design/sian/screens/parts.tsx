"use client"

// 시안 화면들이 함께 쓰는 작은 조각 — 상태 배지 · 상태 열의 폭 맞춤 · 상태 8종을 그리는 조각
import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  Alert,
  DateRange,
  ErrorState,
  FilterBar,
  FilterPick,
  Panel,
  SectionHead,
  Stack,
  StatusBadge,
  Truncate,
  type DateRangeValue,
} from "kriedombu-ui"
import { STATE_LABEL, type State } from "../data"
import { VIEW_STATE_NAME, type ViewState } from "../states"

export function StateBadge({ state }: { state: State }) {
  const s = STATE_LABEL[state]
  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
}

/** DataTable 상태 열의 fit — 가장 긴 배지에 맞춘다 */
export const STATE_FIT = (Object.keys(STATE_LABEL) as State[]).map((k) => (
  <StateBadge key={k} state={k} />
))

/** 화면 정리 표에서 「해당 없음」인 상태 — 그 까닭을 띠로 밝히고 기본 화면을 그대로 보인다 */
export function NotApplicable({
  state,
  reason,
}: {
  state: ViewState
  reason: string
}) {
  return (
    <Alert
      tone="info"
      title={`이 화면에는 「${VIEW_STATE_NAME[state]}」 상태가 없습니다`}
      description={reason}
    />
  )
}

/** 오류 — 그 칸만 다시 시도(명세: 다른 칸은 그대로) */
export function RetryBlock({ title }: { title: string }) {
  const router = useRouter()
  return (
    <ErrorState
      variant="block"
      title={title}
      description="잠시 뒤 다시 시도하세요. 다른 칸은 그대로 볼 수 있습니다."
      onRetry={() => router.refresh()}
      live
    />
  )
}

/** 거절 — 다른 고객사의 것 · 없는 것은 같은 말(있는지 알리지 않음) */
export function NotFoundBlock({ what }: { what: string }) {
  return (
    <ErrorState
      variant="block"
      title="찾을 수 없습니다"
      description={`이 ${what}이 없거나 볼 수 없습니다. 주소를 확인하세요.`}
    />
  )
}

/** 권한 없음 — 조회자는 보기 · 거르기 · 내보내기만(A1 · REQ-47) */
export function ViewerNotice({ what }: { what: string }) {
  return (
    <Alert
      tone="info"
      title="관리자만 할 수 있습니다"
      description={`조회자로 보고 있습니다. ${what}은 관리자에게 부탁하세요. 보기 · 거르기 · 내보내기는 할 수 있습니다.`}
    />
  )
}

/** 비활성 동작의 자리 — 누를 수 없으므로 부르지 않는다 */
export const noop = () => {}

/** 긴 문자열(A4) — 표 칸에서 한 줄로 자르고 끝을 「…」, 전체는 툴팁 */
export function Cut({
  children,
  max = "18rem",
}: {
  children: string
  max?: string
}) {
  return <Truncate maxWidth={max}>{children}</Truncate>
}

/** 기간 · 거르기 한 줄(P1-2 — 범위 한 칸 + 미리 정한 범위). kui DateRange는 늘 폭 100%라 거르기 줄 안에서 한 줄을 다 차지한다
 *  (폭 속성 없음 — kriedombu-ui 결함 후보) → 기간은 FilterPick으로 줄에 두고 「직접 고르기」일 때만 DateRange를 줄 아래에 펼친다 */
export function PeriodFilterBar({
  label,
  presets,
  defaultValue,
  range,
  children,
}: {
  label: string
  presets: readonly { value: string; label: string }[]
  defaultValue: string
  range: DateRangeValue
  children?: ReactNode
}) {
  const [period, setPeriod] = useState<string | null>(defaultValue)
  return (
    <FilterBar label={label}>
      <FilterPick
        label="기간"
        options={[
          ...presets,
          { value: "custom", label: "직접 고르기(31일까지)" },
        ]}
        value={period}
        onChange={setPeriod}
        clearable={false}
      />
      {children}
      {period === "custom" ? (
        <DateRange label="직접 고른 기간" defaultValue={range} />
      ) : null}
    </FilterBar>
  )
}

/** 칸 하나 — 카드 꼴 시안(A · C)은 Panel, 평면 꼴 시안(B · G6 「평면 + 머리카락 선 · 카드 없음」)은 SectionHead + 내용.
 *  구조 · 순서는 같고 겉모양만 다르다. 그래프 칸은 판정(D-017)으로 시안마다 카드(flat={false}) */
export function Block({
  flat,
  title,
  description,
  actions,
  children,
}: {
  flat: boolean
  title: string
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  if (!flat)
    return (
      <Panel
        title={title}
        description={description}
        actions={actions}
        headingLevel={2}
      >
        {children}
      </Panel>
    )
  return (
    <Stack gap="item">
      <SectionHead title={title} description={description} action={actions} />
      {children}
    </Stack>
  )
}
