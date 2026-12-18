// 모의 서버 공용 도구: 씨앗 난수 · 한국 날짜 · 해시 · 응답 꼴
import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

const DAY_MS = 86400000
const KST_MS = 9 * 3600000

/** SHA-256 바이트 */
export function sha256(/** @type {string} */ s) {
  return createHash("sha256").update(s).digest()
}

/** 길이가 달라도 안전하게 견줌 */
export function sameBytes(
  /** @type {Uint8Array} */ a,
  /** @type {Uint8Array} */ b,
) {
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * 씨앗 문자열로 늘 같은 수열을 내는 의사 난수(mulberry32). [0, 1)
 * @param {string} seed
 */
export function rng(seed) {
  let a = sha256(seed).readUInt32BE(0)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** [lo, hi] 정수 */
export function intIn(
  /** @type {() => number} */ r,
  /** @type {number} */ lo,
  /** @type {number} */ hi,
) {
  return lo + Math.floor(r() * (hi - lo + 1))
}

/** 무작위 토큰(시험 · 발급용 — 씨앗 없음) */
export function token(/** @type {string} */ prefix) {
  return `${prefix}.${randomBytes(24).toString("base64url")}`
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** YYYY-MM-DD 꼴이고 실제 날짜인지 */
export function isDay(/** @type {unknown} */ s) {
  if (typeof s !== "string" || !DAY.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** 시각(ms) → 한국 날짜 */
export function kstDay(/** @type {number} */ ms) {
  return new Date(ms + KST_MS).toISOString().slice(0, 10)
}

/** 시각(ms) → UTC 날짜 */
export function utcDay(/** @type {number} */ ms) {
  return new Date(ms).toISOString().slice(0, 10)
}

/** 한국 날짜 00:00의 시각(ms) */
export function kstStart(/** @type {string} */ day) {
  return Date.parse(`${day}T00:00:00Z`) - KST_MS
}

/** UTC 날짜 00:00의 시각(ms) */
export function utcStart(/** @type {string} */ day) {
  return Date.parse(`${day}T00:00:00Z`)
}

/** 날짜 더하기 */
export function addDays(/** @type {string} */ day, /** @type {number} */ n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/** b − a (날 수) */
export function dayDiff(/** @type {string} */ a, /** @type {string} */ b) {
  return Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS,
  )
}

/** [a, b] 날짜 목록 */
export function daysIn(/** @type {string} */ a, /** @type {string} */ b) {
  /** @type {string[]} */
  const out = []
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d)
  return out
}

/** 한국 시각 문자열 2026-12-18T09:30:00+09:00 */
export function isoKst(/** @type {number} */ ms) {
  return `${new Date(ms + KST_MS).toISOString().slice(0, 19)}+09:00`
}

/** 2025-01-01(한국)부터 날 수 — 모의몰 C · L의 단조 증가 ID에 씀 */
export function dayIndex(/** @type {string} */ day) {
  return dayDiff("2025-01-01", day)
}

/**
 * JSON 응답
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [headers]
 */
export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  })
}

/** 오류 응답 { error } */
export function fail(
  /** @type {number} */ status,
  /** @type {string} */ error,
  /** @type {Record<string, string>} */ headers = {},
) {
  return json(status, { error }, headers)
}

/** 응답을 던져 처리 흐름을 끊는다(라우터가 받아 그대로 돌려줌) */
export class MockReply extends Error {
  /** @param {Response} res */
  constructor(res) {
    super("mock reply")
    this.res = res
  }
}

/** 오류 응답을 던짐 */
export function reject(
  /** @type {number} */ status,
  /** @type {string} */ error,
  /** @type {Record<string, string>} */ headers = {},
) {
  return new MockReply(fail(status, error, headers))
}

export const sleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms))
