// 상태 명세 대조표(T-45) — docs/spec/screens.md 「상태 명세」 세 표의 칸마다 그 상태를 보이는 곳과 보여야 할 글
// - 칸 열쇠: 「<화면 머리 첫 낱말> <상태>」(예: 「SC-2 빈」). 「—」 칸은 열쇠가 없어야 하고, 나머지 칸은 모두 있어야 한다
//   (test/unit/states-map.test.mjs가 명세 표와 맞춘다 — 명세에 칸이 늘면 빨강)
// - previews: 견본 쪽(LAYOUT_PREVIEW=1 · /layout-preview 뒤 주소)과 그 쪽에 보여야 할 글 · 처리 중 자리 표시(busy) ·
//   읽는 이름(aria) — test/e2e/states.test.mjs가 연다
// - real: 실제 화면 · 서버를 보는 e2e — 「파일 › it 이름 앞부분」. 그 파일에 그 이름의 it가 있어야 한다(단위 시험)
// 견본 셸의 고정 띠(「사고 스위치가 켜져 있습니다 — …」 · app/layout-preview/shell.tsx)와 겹치는 글은 쓰지 않는다

/** @typedef {{ url: string, texts?: string[], busy?: true, aria?: string[] }} Preview */
/** @typedef {{ previews?: Preview[], real?: string[] }} Cell */

const STATES = "test/e2e/states.test.mjs"
const SESSION = `${STATES} › 세션 만료 · 로그인 없음`
const NOT_ADMIN = "관리자만 할 수 있습니다"

/**
 * 명세에 상태 표는 있지만 화면을 아직 만들지 않은 화면(머리 첫 낱말 → 화면이 생길 파일 · 까닭).
 * 이 화면의 칸은 대조표에 없어도 되고, 있으면 빨강(둘 중 하나). 적은 파일이 생기면 빨강 — 화면을 만든 차례에
 * 칸을 STATE_MAP에 넣고 여기서 뺀다(뒤 순서 12-E). 화면 없이 명세만 먼저 쓰는 차례(12-A)의 칸이 대조에서 새지 않게
 * @type {Record<string, { until: string, why: string }>}
 */
export const STATE_PLANNED = {
  "SC-2.1": {
    until: "app/(app)/agent/drawer.tsx",
    why: "뒤 순서 12-E — AI 질문 서랍",
  },
  "SC-2.4": {
    until: "app/(app)/agent/proposal-card.tsx",
    why: "뒤 순서 12-E — 제안 카드 · 승인 확인",
  },
  "SC-10": {
    until: "app/(app)/agent/page.tsx",
    why: "뒤 순서 12-E — 에이전트 기록",
  },
}

/** @type {Record<string, Cell>} */
export const STATE_MAP = {
  // ── SC-1 로그인
  "SC-1 기본": { real: [`${STATES} › SC-1 기본`] },
  "SC-1 로딩": { real: [`${STATES} › SC-1 로딩`] },
  "SC-1 오류": { real: [`${STATES} › SC-1 오류`] },
  "SC-1 성공": {
    real: [
      `${STATES} › SC-1 로딩`,
      "test/e2e/home.test.mjs › 로그인 없이 첫 화면을 열면 로그인으로",
    ],
  },

  // ── SC-2 통합 매출
  "SC-2 기본": {
    previews: [{ url: "/sales", texts: ["통합 매출", "채널별", "수집 상태"] }],
  },
  "SC-2 로딩": {
    previews: [
      { url: "/sales?state=loading", texts: ["통합 매출"], busy: true },
    ],
  },
  "SC-2 빈": {
    previews: [
      {
        url: "/sales?state=empty",
        texts: [
          "아직 받은 데이터가 없습니다",
          "수집 로그에서 지금 수집을 누르세요.",
          "수집 로그로",
        ],
      },
    ],
  },
  "SC-2 오류": {
    previews: [
      {
        url: "/sales?state=error",
        texts: [
          "데이터를 불러오지 못했습니다",
          "다른 칸은 그대로 볼 수 있습니다.",
          "다시 시도",
          "수집 상태",
        ],
      },
    ],
  },
  "SC-2 거절": { real: [SESSION] },
  "SC-2 성공 + 경고": {
    previews: [
      {
        url: "/sales",
        texts: ["끝내 실패 1건 · 확인 필요 2건", "수집이 멈춘 곳: 모의몰 L"],
      },
      {
        url: "/sales?state=stale",
        texts: ["마지막 성공이 24시간보다 오래됨"],
      },
    ],
  },
  "SC-2 권한 없음": {
    previews: [{ url: "/sales?state=forbidden", texts: [NOT_ADMIN] }],
  },
  "SC-2 데모 상태": {
    previews: [
      { url: "/sales", texts: ["잠정"] },
      { url: "/sales?state=running", texts: ["수집 중", "작업 2개 도는 중"] },
    ],
  },

  // ── SC-3 수집 로그 · SC-4 작업 상세
  "SC-3 기본": {
    previews: [
      { url: "/collect/runs", texts: ["끝내 실패 1건"], aria: ["실행 목록"] },
      { url: "/collect/checks", texts: ["확인 필요"] },
      { url: "/collect/runs?job=fail", texts: ["작업 ID 복사"] },
    ],
  },
  "SC-3 로딩": {
    previews: [
      { url: "/collect/runs?state=loading", texts: ["수집 로그"], busy: true },
      {
        url: "/collect/checks?state=loading",
        texts: ["수집 로그"],
        busy: true,
      },
      { url: "/collect/events?state=loading", texts: ["사건 줄"], busy: true },
    ],
  },
  "SC-3 빈": {
    previews: [
      {
        url: "/collect/runs?state=empty",
        texts: ["아직 수집한 적이 없습니다", "지금 수집"],
      },
    ],
  },
  "SC-3 오류": {
    previews: [
      {
        url: "/collect/runs?state=error",
        texts: ["실행 목록을 불러오지 못했습니다"],
      },
      {
        url: "/collect/checks?state=error",
        texts: ["확인 필요 목록을 불러오지 못했습니다"],
      },
      {
        url: "/collect/runs?job=error",
        texts: ["작업 상세를 불러오지 못했습니다"],
      },
      {
        url: "/collect/events?state=error",
        texts: ["사건 줄을 불러오지 못했습니다"],
      },
    ],
  },
  "SC-3 거절": {
    previews: [
      { url: "/collect/runs?job=notfound", texts: ["작업을 찾을 수 없습니다"] },
      {
        url: "/collect/events?state=notfound",
        texts: ["작업을 찾을 수 없습니다"],
      },
    ],
    real: [SESSION, "test/e2e/collect-actions.test.mjs › T-76 일부만 성공"],
  },
  "SC-3 성공": {
    real: [
      "test/e2e/collect-routes.test.mjs › 누르면 바로 「시작」",
      "test/e2e/collect-actions.test.mjs › T-42 · L1",
    ],
  },
  "SC-3 성공 + 경고": {
    previews: [
      {
        url: "/collect/runs",
        texts: [
          "작업 12개 중 11개 끝 · 1개 끝내 실패",
          "끝나지 않은 작업 8개는 다음 실행에서 이어 받습니다.",
          "일부만 성공",
        ],
      },
    ],
  },
  "SC-3 권한 없음": {
    previews: [
      { url: "/collect/runs?state=forbidden", texts: [NOT_ADMIN] },
      { url: "/collect/runs?job=fail&state=forbidden", texts: [NOT_ADMIN] },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-3 데모 상태": {
    previews: [{ url: "/collect/checks", texts: ["지금 판", "새 판"] }],
    real: ["test/e2e/collect-routes.test.mjs › 누르면 바로 「시작」"],
  },

  // ── SC-5 사고 스위치
  "SC-5 기본": {
    previews: [
      { url: "/collect/faults", texts: ["사고 스위치 2개가 켜져 있습니다"] },
      { url: "/collect/faults?state=off", texts: ["F12"] },
    ],
  },
  "SC-5 로딩": {
    previews: [
      {
        url: "/collect/faults?state=loading",
        texts: ["사고 스위치"],
        busy: true,
      },
    ],
  },
  "SC-5 오류": {
    previews: [
      {
        url: "/collect/faults?state=error",
        texts: ["스위치 상태를 불러오지 못했습니다."],
      },
    ],
  },
  "SC-5 거절": { real: [SESSION] },
  "SC-5 성공": {
    previews: [
      {
        url: "/collect/faults?state=success",
        texts: ["켰습니다. 30분 뒤 저절로 꺼집니다."],
      },
    ],
    real: ["test/e2e/faults-screen.test.mjs › 실제 화면: 칸을 눌러 켬"],
  },
  "SC-5 성공 + 경고": {
    previews: [
      {
        url: "/collect/faults?state=band",
        texts: ["사고 스위치 2개가 켜져 있습니다", "사고 스위치 보기"],
      },
    ],
    real: ["test/e2e/faults-screen.test.mjs › 모의 서버가 켠 스위치는"],
  },
  "SC-5 권한 없음": {
    previews: [
      {
        url: "/collect/faults?state=forbidden",
        texts: ["관리자만 볼 수 있습니다"],
      },
    ],
  },

  // ── SC-7 비용 · 목표
  "SC-7 기본": {
    previews: [
      { url: "/settings/costs", texts: ["판매 곳마다 수수료율", "바뀐 내역"] },
      { url: "/settings/costs?tab=targets", texts: ["넣은 목표"] },
    ],
  },
  "SC-7 로딩": {
    previews: [
      {
        url: "/settings/costs?state=loading",
        texts: ["비용 · 목표"],
        busy: true,
      },
    ],
  },
  "SC-7 빈": {
    previews: [
      {
        url: "/settings/costs?state=empty",
        texts: [
          "아직 넣은 비용이 없습니다",
          "판매 곳마다 값과 적용 시작일을 넣고 저장하세요.",
        ],
      },
      {
        url: "/settings/costs?tab=targets&state=empty",
        texts: ["아직 넣은 목표가 없습니다"],
      },
    ],
  },
  "SC-7 오류": {
    previews: [
      {
        url: "/settings/costs?state=error",
        texts: ["판매 수수료를 불러오지 못했습니다", "다시 시도"],
      },
      {
        url: "/settings/costs?tab=targets&state=error",
        texts: ["목표를 불러오지 못했습니다"],
      },
    ],
  },
  "SC-7 거절": {
    previews: [
      {
        url: "/settings/costs?state=rejected",
        texts: ["저장하지 못했습니다", "0 이상 100 미만으로 넣으세요"],
      },
      {
        url: "/settings/costs?tab=targets&state=rejected",
        texts: ["저장하지 못했습니다", "0보다 큰 정수로 넣으세요."],
      },
    ],
    real: [
      SESSION,
      "test/e2e/settings-screen.test.mjs › 틀린 값 → 그 칸 아래 까닭",
    ],
  },
  "SC-7 성공": {
    previews: [
      {
        url: "/settings/costs?state=success",
        texts: ["저장했습니다. 2026-12-19부터 적용합니다."],
      },
      {
        url: "/settings/costs?tab=targets&state=success",
        texts: ["저장했습니다. 2026-12부터 적용합니다."],
      },
    ],
  },
  "SC-7 권한 없음": {
    previews: [{ url: "/settings/costs?state=forbidden", texts: [NOT_ADMIN] }],
    real: [
      "test/e2e/settings-screen.test.mjs › 비용 · 목표: 문구 · 표 읽기 전용",
    ],
  },
  "SC-7 많음": {
    previews: [
      {
        url: "/settings/costs?state=many",
        texts: ["최근 것부터 · 모두 47줄"],
        aria: ["바뀐 내역 쪽"],
      },
    ],
  },

  // ── SC-9 멤버 · 역할
  "SC-9 기본": {
    previews: [
      {
        url: "/settings/members",
        texts: ["멤버 · 역할", "대기 중 초대", "초대"],
      },
    ],
  },
  "SC-9 로딩": {
    previews: [
      {
        url: "/settings/members?state=loading",
        texts: ["멤버 · 역할"],
        busy: true,
      },
    ],
  },
  // 명세: 「체험 계정 둘이 늘 있어 비지 않음」 — 체험 계정 줄이 늘 보이는지
  "SC-9 빈": {
    previews: [
      {
        url: "/settings/members",
        texts: ["체험 계정 — 여럿이 함께 써서 바꾸거나 뺄 수 없습니다"],
      },
    ],
  },
  "SC-9 오류": {
    previews: [
      {
        url: "/settings/members?state=error",
        texts: ["멤버를 불러오지 못했습니다", "다시 시도"],
      },
    ],
  },
  "SC-9 거절": {
    previews: [
      {
        url: "/settings/members?state=rejected",
        texts: ["바꾸지 못했습니다", "마지막 관리자입니다"],
      },
      {
        url: "/settings/members",
        texts: ["체험 계정 — 여럿이 함께 써서 바꾸거나 뺄 수 없습니다"],
      },
    ],
  },
  "SC-9 성공": {
    previews: [
      {
        url: "/settings/members?state=success",
        texts: ["초대 링크를 만들었습니다", "링크 복사"],
      },
    ],
    real: ["test/e2e/settings-screen.test.mjs › 역할 바꾸기 → 「바꿨습니다」"],
  },
  "SC-9 권한 없음": {
    previews: [
      { url: "/settings/members?state=forbidden", texts: [NOT_ADMIN] },
    ],
  },
  "SC-9 많음": {
    previews: [{ url: "/settings/members?state=many", aria: ["멤버 쪽"] }],
  },
  "SC-9 긴 문자열": {
    previews: [
      {
        url: "/settings/members?state=long",
        texts: ["고객사 A 온라인 사업부 운영팀"],
      },
    ],
  },

  // ── SC-6 연결 관리 · 상세
  "SC-6 기본": {
    previews: [
      { url: "/connections", texts: ["저절로 멈춤"] },
      { url: "/connections/detail", texts: ["개요", "수집 기록", "설정"] },
    ],
  },
  "SC-6 로딩": {
    previews: [
      { url: "/connections?state=loading", texts: ["연결"], busy: true },
      {
        url: "/connections/detail?state=loading",
        texts: ["연결 상세"],
        busy: true,
      },
    ],
  },
  "SC-6 빈": {
    previews: [
      {
        url: "/connections/detail?state=file-empty",
        texts: ["아직 넣은 줄이 없습니다", "파일 올리기", "손 입력"],
      },
    ],
  },
  "SC-6 오류": {
    previews: [
      {
        url: "/connections?state=error",
        texts: ["연결 목록을 불러오지 못했습니다", "다시 시도"],
      },
      {
        url: "/connections/detail?state=error",
        texts: ["연결을 불러오지 못했습니다"],
      },
      {
        url: "/connections/reconnect?state=failed",
        texts: ["저장하지 못했습니다"],
      },
      { url: "/connections/upload?state=failed", texts: ["넣지 못했습니다"] },
    ],
  },
  "SC-6 거절": {
    previews: [
      { url: "/connections/reconnect?state=auth", texts: ["자격이 틀립니다"] },
      { url: "/connections/upload?state=bad", texts: ["틀린 줄 3개"] },
      { url: "/connections/manual?state=errors", texts: ["틀린 칸 3개"] },
    ],
  },
  "SC-6 성공": {
    previews: [
      {
        url: "/connections/detail?state=reconnected",
        texts: ["다시 연결했습니다"],
      },
      {
        url: "/connections/upload?state=done",
        texts: ["1,228줄을 넣었습니다(이미 넣은 줄 12건)"],
      },
      {
        url: "/connections/manual?state=done",
        texts: ["2줄을 넣었습니다(이미 넣은 줄 1건)"],
      },
    ],
    real: [
      "test/e2e/connections-screen.test.mjs › 연결 상세: 지금 수집(이 연결만)",
    ],
  },
  "SC-6 성공 + 경고": {
    previews: [
      {
        url: "/connections/detail?state=auto",
        texts: [
          "연속 3번 끝내 실패해 저절로 멈췄습니다",
          "다시 켜기",
          "해결 안내",
        ],
      },
    ],
  },
  "SC-6 권한 없음": {
    previews: [
      { url: "/connections?state=forbidden", texts: [NOT_ADMIN] },
      { url: "/connections/detail?state=forbidden", texts: [NOT_ADMIN] },
    ],
    real: ["test/e2e/connections-screen.test.mjs › 조회자: 바꾸는 동작 비활성"],
  },
  "SC-6 많음": {
    previews: [
      {
        url: "/connections/detail?tab=history&state=history-many",
        texts: ["걸린 시간"],
      },
    ],
  },
  "SC-6 긴 문자열": {
    previews: [
      { url: "/connections?state=long", texts: ["겨울 한정 팝업 스토어"] },
    ],
  },

  // ── SC-8 알림 · 보고 · 머리말 알림함
  "SC-8 기본": {
    previews: [
      { url: "/settings/notify", texts: ["알림 · 보고"] },
      {
        url: "/notifications",
        texts: ["수집 끝내 실패 — 모의몰 P · 브랜드 A1"],
      },
    ],
  },
  "SC-8 로딩": {
    previews: [
      {
        url: "/settings/notify?state=loading",
        texts: ["알림 · 보고"],
        busy: true,
      },
      { url: "/notifications?state=loading", texts: ["알림"], busy: true },
    ],
  },
  "SC-8 빈": {
    previews: [
      { url: "/notifications?state=empty", texts: ["새 알림이 없습니다"] },
      {
        url: "/settings/notify?state=none",
        texts: ["모의 수신함을 만들면 웹훅을 볼 수 있습니다"],
      },
    ],
  },
  "SC-8 오류": {
    previews: [
      {
        url: "/notifications?state=error",
        texts: ["알림을 불러오지 못했습니다"],
      },
      {
        url: "/settings/notify?state=error",
        texts: ["알림 설정을 불러오지 못했습니다"],
      },
      { url: "/settings/notify?state=failed", texts: ["저장하지 못했습니다"] },
    ],
  },
  "SC-8 거절": {
    previews: [
      {
        url: "/settings/notify?state=invalid",
        texts: ["고칠 칸 2개", "이 데모의 모의 수신함 주소만 넣을 수 있습니다"],
      },
    ],
  },
  "SC-8 성공": {
    previews: [
      { url: "/settings/notify?state=saved", texts: ["저장했습니다"] },
      {
        url: "/notifications?state=done",
        texts: ["모두 읽음으로 표시했습니다"],
      },
    ],
  },
  "SC-8 성공 + 경고": {
    previews: [
      {
        url: "/settings/notify",
        texts: ["보내지 못한 알림 2건 — 다음 수집 때 다시 보냅니다"],
      },
    ],
  },
  "SC-8 권한 없음": {
    previews: [
      {
        url: "/settings/notify?state=forbidden",
        texts: ["관리자만 볼 수 있습니다"],
      },
      {
        url: "/notifications?state=viewer",
        texts: ["조회자도 알림을 봅니다", "읽음 표시는 내 것만 바뀝니다."],
      },
    ],
    real: ["test/e2e/notifications-screen.test.mjs › 조회자: 알림함은 봄"],
  },
  "SC-8 많음": {
    previews: [
      { url: "/notifications?state=many", texts: ["50개 중 15개 보임"] },
    ],
  },
  "SC-8 긴 문자열": {
    previews: [
      { url: "/notifications?state=long", texts: ["겨울 한정 상품 전용"] },
    ],
  },

  // ── SC-4.1 사건 줄 페이지 · 모의 수신함
  "SC-4.1 기본": {
    previews: [
      { url: "/collect/events", texts: ["사건 줄", "복구 시각"] },
      {
        url: "/mock-inbox?state=picked",
        texts: ["머리글", "본문", "idempotency-key"],
      },
    ],
  },
  "SC-4.1 로딩": {
    previews: [
      { url: "/collect/events?state=loading", texts: ["사건 줄"], busy: true },
      { url: "/mock-inbox?state=loading", texts: ["모의 수신함"], busy: true },
    ],
  },
  "SC-4.1 빈": {
    previews: [
      {
        url: "/collect/events?state=empty",
        texts: ["아직 일어난 일이 없습니다"],
      },
      { url: "/mock-inbox?state=empty", texts: ["받은 웹훅이 없습니다"] },
    ],
  },
  "SC-4.1 오류": {
    previews: [
      {
        url: "/collect/events?state=error",
        texts: ["사건 줄을 불러오지 못했습니다"],
      },
      {
        url: "/mock-inbox?state=error",
        texts: ["수신함을 불러오지 못했습니다"],
      },
    ],
  },
  "SC-4.1 거절": {
    previews: [
      {
        url: "/collect/events?state=notfound",
        texts: ["작업을 찾을 수 없습니다"],
      },
      {
        url: "/mock-inbox?state=notfound",
        texts: ["찾을 수 없습니다 — 주소의 수신함 키를 확인하세요"],
      },
    ],
    real: ["test/e2e/collect-actions.test.mjs › T-76 일부만 성공"],
  },
  "SC-4.1 성공 + 경고": {
    previews: [
      { url: "/collect/events", texts: ["복구 시각", "2026-12-18 11:02:10"] },
    ],
  },
  "SC-4.1 권한 없음": {
    previews: [
      {
        url: "/collect/events?state=forbidden",
        texts: ["복구 시각", NOT_ADMIN],
      },
    ],
  },
  "SC-4.1 많음": {
    previews: [
      { url: "/collect/events?state=many", texts: ["사건 137개"] },
      { url: "/mock-inbox?state=many", texts: ["최근 50개"] },
    ],
  },
  "SC-4.1 긴 문자열": {
    previews: [
      {
        url: "/collect/events?state=long",
        texts: ["retry-after-reconnect-0007"],
      },
      { url: "/mock-inbox?state=long", aria: ["본문 복사"] },
    ],
  },
}
