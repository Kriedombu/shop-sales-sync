/** SQL 글 견주기용 — 빈칸 · 줄바꿈을 하나로(목록 test/sql-catalog.mjs와 README 도우미 scripts/sql/readme.mjs가 같이 씀) */
export const squash = (/** @type {string} */ t) => t.replace(/\s+/g, " ").trim()
