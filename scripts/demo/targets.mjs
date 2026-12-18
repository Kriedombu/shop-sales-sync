// 사람이 돌리는 확인 실행기(demo:*)의 로컬 DB — 시험 DB(sss_test_*) · 개발 DB(sss_*)와 겹치지 않게 따로 둔다
export const DEMO_TARGETS = [
  { tenant: "a", db: "sss_demo_a", role: "sss_demo_a_app" },
]
