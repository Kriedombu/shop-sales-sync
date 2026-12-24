// 배포를 피할 때(예약 수집 앞뒤 59분) — pnpm release가 배포 단계 앞에서 부름(결정 D-062)
// 예약이 배포 전후 확인 사이에 돌면 D5(배포 전후 데이터 같음)가 빨강이 되고 cron 확인의 「배포 뒤 첫 예약」이 흐려진다.
// 예약 시각은 vercel.json crons(UTC 「분 시 * * *」)에서 읽는다 — 손으로 적은 시각이 예약을 고칠 때 따라가지 않는 꼴(R-351)을 피함
//   node scripts/release/window.mjs   → 기다릴 초(0이면 지금 배포해도 됨) · 둘째 줄에 까닭
//   RELEASE_NOW=<ISO 시각> · RELEASE_NOW_FILE=<ISO 시각이 든 파일> → 지금 대신(시험용 — 파일은 가짜 sleep이 앞으로 돌림)
import { readFileSync } from "node:fs"
import { join } from "node:path"

/** 예약 앞뒤로 피하는 폭(분) */
export const GUARD_MIN = 59

/**
 * vercel.json crons의 「분 시 * * *」 → 하루 안 UTC 분
 * @param {{ schedule: string }[]} crons
 */
export function cronMinutes(crons) {
  return crons.map(({ schedule }) => {
    const m = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(schedule.trim())
    if (!m) throw new Error(`날마다 도는 꼴이 아닌 예약: ${schedule}`)
    return Number(m[2]) * 60 + Number(m[1])
  })
}

/**
 * 지금이 예약 ± GUARD_MIN 안이면 벗어날 때까지 기다릴 밀리초 · 아니면 0
 * @param {Date} now
 * @param {number[]} utcMinutes 하루 안 UTC 분
 * @returns {{ waitMs: number, cron: number | null }}
 */
export function waitFor(now, utcMinutes) {
  const DAY = 24 * 60 * 60_000
  const t = now.getTime()
  const dayStart = Math.floor(t / DAY) * DAY
  let best = { waitMs: 0, cron: /** @type {number | null} */ (null) }
  for (const min of utcMinutes)
    for (const d of [-1, 0, 1]) {
      const at = dayStart + d * DAY + min * 60_000
      const from = at - GUARD_MIN * 60_000
      const to = at + GUARD_MIN * 60_000
      if (t >= from && t < to + 60_000) {
        // 「앞뒤 59분」 = 예약 분을 가운데 둔 [−59, +59]분 — 그 다음 분(+60분 0초)부터 됨
        const wait = to + 60_000 - t
        if (wait > best.waitMs) best = { waitMs: wait, cron: at }
      }
    }
  return best
}

/** @param {number} ms */
const kst = (ms) => new Date(ms + 9 * 60 * 60_000).toISOString().slice(11, 16)

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = join(import.meta.dirname, "../..")
  const conf = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"))
  const fake = process.env.RELEASE_NOW_FILE
    ? readFileSync(process.env.RELEASE_NOW_FILE, "utf8").trim()
    : process.env.RELEASE_NOW
  const now = fake ? new Date(fake) : new Date()
  if (Number.isNaN(now.getTime())) throw new Error(`시각을 읽지 못함: ${fake}`)
  const { waitMs, cron } = waitFor(now, cronMinutes(conf.crons ?? []))
  console.log(Math.ceil(waitMs / 1000))
  console.log(
    cron === null
      ? `예약 앞뒤 ${GUARD_MIN}분 밖 — 지금 배포`
      : `예약(한국 ${kst(cron)}) 앞뒤 ${GUARD_MIN}분 안 — 한국 ${kst(now.getTime() + waitMs)}까지 기다림`,
  )
}
