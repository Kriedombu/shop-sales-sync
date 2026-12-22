// 배포 뒤 확인(pnpm check:deploy after)의 판정 — 순수 함수로 떼어 시험한다(test/unit/deploy-judge.test.mjs · 재현 기록 R-073)
// 2026-12-21 첫 배포 확인에서 판정 둘이 틀렸다:
// - 작업 화면: 「작업 ID가 HTML에 있나」로 봤다 → 동적 경로의 매개변수는 주소에서 그대로 RSC 데이터(self.__next_f)에 실려
//   「찾을 수 없음」 화면에도 ID가 있다 → D1(자기 작업 보임)은 늘 초록 · D6(다른 고객사 작업 안 보임)은 늘 빨강.
//   → 화면 글(「작업을 찾을 수 없습니다」 · 「불러오지 못했습니다」)로 가른다
// - 서버 로그: `vercel logs --json` 한 줄은 {"type":"log","data":{…}}인데 맨 바깥의 message를 찾아 늘 0줄(거짓 초록).
//   → type으로 가르고, 모르는 꼴의 줄이 있으면 「읽지 못함」으로 실패시킨다

/** 작업 상세의 「찾을 수 없음」 제목(app/copy.ts COPY.screens.job.notFound — 시험이 같은지 확인) */
export const JOB_NOT_FOUND = "작업을 찾을 수 없습니다"
/** 화면의 읽기 실패 글(copy.ts의 error · loadError가 모두 이 말로 끝남) */
export const LOAD_ERROR = /불러오지 못했습니다/

/**
 * 작업 상세(/collect/jobs/<id>) HTML이 무엇을 보였나
 * @param {string} html
 * @returns {"shown" | "notFound" | "error"}
 */
export function jobPage(html) {
  if (html.includes(JOB_NOT_FOUND)) return "notFound"
  if (LOAD_ERROR.test(html)) return "error"
  return "shown"
}

/**
 * `vercel logs --json` 출력에서 런타임 로그 줄(질의로 이미 오류 · 치명만 골라 받음)
 * @param {string} stdout
 * @returns {{ records: { requestPath: string, message: string }[], unknown: number }}
 */
export function runtimeLogs(stdout) {
  /** @type {{ requestPath: string, message: string }[]} */
  const records = []
  let unknown = 0
  for (const line of stdout.split("\n")) {
    const t = line.trim()
    if (!t.startsWith("{")) continue
    /** @type {any} */
    let o
    try {
      o = JSON.parse(t)
    } catch {
      unknown++
      continue
    }
    if (o?.type === "summary") continue
    if (o?.type === "log" && o.data && typeof o.data.message === "string")
      records.push({
        requestPath: String(o.data.requestPath ?? ""),
        message: o.data.message,
      })
    else unknown++
  }
  return { records, unknown }
}

/**
 * 배포 뒤 브라우저로 여는 주요 화면(D2 · D4 — 로컬 시험 test/e2e/console-clean.test.mjs도 같은 목록)
 * @param {string} [jobId] 작업 상세에 열 작업(없으면 뺌)
 */
export function mainPages(jobId) {
  return [
    "/",
    "/?compare=prev&brand=b1",
    "/collect",
    ...(jobId ? [`/collect/jobs/${jobId}`] : []),
    "/collect/faults",
    "/collect/metrics",
    "/connections",
    "/connections/new/bank",
    "/recon",
    "/notifications",
    "/settings/costs",
    "/settings/members",
    "/settings/notify",
  ]
}
