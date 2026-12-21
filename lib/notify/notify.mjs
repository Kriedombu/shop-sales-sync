// 알림 줄 쌓기(docs/spec/data-model.md 「알림」 · 결정 8-4 ①). 늘 일이 일어난 트랜잭션 안에서 부른다 —
// 그 트랜잭션이 되돌려지면 알림도 없고(헛알림 0), 같은 일을 두 번 세어도 idem_key 고유 제약이 한 줄로 막는다(T-65).
// 켜진 웹훅 받는 곳마다 보낼 줄(webhook_delivery pending)도 같은 트랜잭션에서 — 보내기는 실행 끝에 트랜잭션 밖에서(deliver.mjs)

import { NO_BRAND } from "../db/brand.mjs"

/**
 * @typedef {"job_failed_final" | "source_auto_paused" | "anomaly" | "report_daily" | "report_weekly" | "recon_mismatch"} NotificationKind
 * @typedef {Omit<import("@prisma/client").PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">} Tx
 */

/** 알림 종류(설정 표의 순서) */
export const NOTIFICATION_KINDS = /** @type {const} */ ([
  "job_failed_final",
  "source_auto_paused",
  "anomaly",
  "report_daily",
  "report_weekly",
  "recon_mismatch",
])

/**
 * 알림 한 줄. 꺼 둔 종류는 쌓지 않음(null) · 같은 키가 이미 있으면 null
 * @param {Tx} tx
 * @param {{ kind: NotificationKind, idemKey: string, subject: Record<string, unknown>, title: string, body: string }} n
 * @returns {Promise<string | null>} 새로 쌓은 알림 ID
 */
export async function notify(tx, n) {
  /** @type {{ enabled: boolean }[]} */
  const rule =
    await tx.$queryRaw`SELECT enabled FROM notification_rule WHERE kind = ${n.kind}::notification_kind`
  if (!rule[0]?.enabled) return null
  /** @type {{ id: string }[]} */
  const ins = await tx.$queryRaw`
    INSERT INTO notification (kind, idem_key, subject, title, body, created_at)
    VALUES (${n.kind}::notification_kind, ${n.idemKey}, ${JSON.stringify(n.subject)}::jsonb, ${n.title}, ${n.body},
      clock_timestamp())
    ON CONFLICT (idem_key) DO NOTHING RETURNING id::text`
  const id = ins[0]?.id ?? null
  if (id)
    await tx.$executeRaw`
      INSERT INTO webhook_delivery (notification_id, endpoint_id)
      SELECT ${id}::bigint, e.id FROM webhook_endpoint e WHERE e.enabled
      ON CONFLICT DO NOTHING`
  return id
}

/** 계정 하나의 이름(곳 · 브랜드) — 알림 제목에 씀 */
export async function accountLabel(
  /** @type {Tx} */ tx,
  /** @type {string} */ accountId,
) {
  /** @type {{ source: string, brand: string, file_name: string | null }[]} */
  const r = await tx.$queryRaw`
    SELECT s.display_name AS source, coalesce(b.name, ${NO_BRAND}) AS brand, a.display_name AS file_name
    FROM source_account a JOIN source s ON s.code = a.source_code LEFT JOIN brand b ON b.id = a.brand_id
    WHERE a.id = ${accountId}::uuid`
  const x = r[0]
  return x ? `${x.file_name ?? x.source} · ${x.brand}` : accountId
}
