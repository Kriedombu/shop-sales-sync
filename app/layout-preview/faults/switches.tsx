"use client"

// 배치 견본의 스위치 묶음(누르면 견본 안에서만 바뀜)
import { Stack, Switch } from "kriedombu-ui"

const ON = new Set(["모의몰 P:F01 인증 만료", "매체 G:F02 호출 제한"])

export default function FaultSwitches({
  source,
  faults,
}: {
  source: string
  faults: string[]
}) {
  return (
    <Stack gap="tight">
      {faults.map((f) => (
        <Switch key={f} defaultSelected={ON.has(`${source}:${f}`)}>
          {f}
        </Switch>
      ))}
    </Stack>
  )
}

/** 표 칸 하나의 스위치 — 보이는 글은 없고(열 머리가 사고 번호) 낭독기는 「곳 · 사고」 전체 이름을 읽는다 */
export function FaultCell({
  source,
  fault,
}: {
  source: string
  fault: string
}) {
  return (
    <Switch
      defaultSelected={ON.has(`${source}:${fault}`)}
      aria-label={`${source} · ${fault}`}
    >
      {null}
    </Switch>
  )
}
