// 와이어프레임의 회색 상자 — 영역 이름(제목) · 근거(빈도 n/N 또는 요구 ID) · 회색 막대(Skeleton)
import type { ReactNode } from "react"
import { Panel, Skeleton, SkeletonGroup } from "kriedombu-ui"

export function Region({
  name,
  basis,
  lines = 2,
  children,
}: {
  name: string
  /** 빈도 근거(「W2 9/9」) · 요구(「REQ-30」) · 「근거 없음 — 디자인 시스템 기본」 */
  basis: string
  lines?: number
  children?: ReactNode
}) {
  return (
    <Panel title={name} description={basis}>
      {children ?? (
        <SkeletonGroup label={`${name} 자리`}>
          <Skeleton lines={lines} />
        </SkeletonGroup>
      )}
    </Panel>
  )
}
