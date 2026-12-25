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
export const STATE_PLANNED = {}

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
          "수집 로그에서 지금 수집을 누르십시오.",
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

  // ── SC-2.1 AI 질문 서랍 · SC-2.4 제안 카드 · SC-2.5 승인 확인 · SC-10 에이전트 기록(뒤 순서 12-E — 견본 app/layout-preview/agent/samples.ts)
  "SC-2.1 기본": {
    previews: [
      {
        url: "/sales?ask=base",
        texts: [
          "지난 7일 매출과 광고비는?",
          "8,412,300,000원",
          "쓴 지표 · 기간 · 조건",
          "보내기",
        ],
        aria: ["근거 표"],
      },
    ],
  },
  "SC-2.1 로딩": {
    previews: [
      { url: "/sales?ask=loading", texts: ["급증을 찾는 중"], busy: true },
    ],
  },
  "SC-2.1 빈": {
    previews: [
      {
        url: "/sales?ask=empty",
        texts: [
          "어제 매출은?",
          "지난 7일 광고비는?",
          "광고비가 급증한 캠페인이 있습니까?",
        ],
      },
    ],
  },
  "SC-2.1 오류": {
    previews: [
      {
        url: "/sales?ask=error",
        texts: [
          "AI를 부르지 못했습니다(AI 서비스에 닿지 못했습니다)",
          "다시 묻기",
        ],
      },
    ],
  },
  "SC-2.1 거절": {
    previews: [
      {
        url: "/sales?ask=rejected",
        texts: ["1분에 5번까지 물을 수 있습니다. 잠시 뒤 다시 물으십시오."],
      },
    ],
  },
  "SC-2.1 성공 + 경고": {
    previews: [{ url: "/sales?ask=warn", texts: ["근거에서 찾지 못한 숫자"] }],
  },
  "SC-2.1 권한 없음": {
    previews: [
      {
        url: "/sales?state=forbidden&ask=base",
        texts: ["8,412,300,000원", "보내기"],
      },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-2.1 데모 상태": {
    previews: [
      {
        url: "/sales?ask=base",
        texts: ["모의 응답 — 실제 AI를 부르지 않습니다"],
      },
      { url: "/sales?ask=live", texts: ["실제 AI — 답마다 비용이 듭니다"] },
    ],
    real: ["test/e2e/agent.test.mjs › T-86"],
  },
  "SC-2.1 많음": {
    previews: [
      {
        url: "/sales?ask=many",
        texts: [
          "한 대화는 20번까지 물을 수 있습니다. 「새 대화」를 눌러 이어 물으십시오",
        ],
      },
    ],
  },
  "SC-2.1 긴 문자열": {
    previews: [
      {
        url: "/sales?ask=longq",
        texts: [
          "해외 직구 전용관을 빼고 매체 G · M을 함께 봐 줘",
          "해외 직구 전용관 제외 · 검색 광고 확장 캠페인",
        ],
        aria: ["근거 표"],
      },
    ],
  },
  "SC-2.4 기본": {
    previews: [
      {
        url: "/sales?ask=proposal",
        texts: [
          "겨울 시즌 검색",
          "일 예산을 30만 원에서 18만 원으로 줄이자고 제안합니다.",
          "지금 예산",
          "제안 예산",
          "앞 7일 평균",
          "승인",
          "거절",
        ],
      },
    ],
  },
  "SC-2.4 로딩": {
    previews: [
      {
        url: "/sales?ask=proposal&dialog=pending",
        texts: ["예산을 바꾸시겠습니까?", "매체에 예산 바꾸기를 요청했습니다"],
        busy: true,
      },
    ],
  },
  "SC-2.4 빈": {
    previews: [
      {
        url: "/sales?ask=nospike",
        texts: [
          "기준(앞 7일 평균의 2.5배 · 1만 원 이상)을 넘은 캠페인이 없습니다",
        ],
      },
    ],
  },
  "SC-2.4 오류": {
    previews: [
      {
        url: "/sales?ask=failed",
        texts: [
          "매체가 예산을 바꾸지 못했습니다",
          "제안 뒤 예산이 바뀌어 실행하지 않았습니다",
          "결과 확인",
        ],
      },
      {
        url: "/sales?ask=proposal&dialog=error",
        texts: ["매체가 예산을 바꾸지 못했습니다", "매체 예산은 그대로입니다."],
      },
    ],
  },
  "SC-2.4 거절": {
    previews: [
      {
        url: "/sales?ask=proposal&dialog=already",
        texts: ["이미 처리된 제안입니다"],
      },
    ],
  },
  "SC-2.4 성공": {
    previews: [
      {
        url: "/sales?ask=done",
        texts: [
          "승인했습니다. 매체 예산을 18만 원으로 바꿨습니다",
          "거절했습니다",
        ],
      },
    ],
  },
  "SC-2.4 권한 없음": {
    previews: [
      { url: "/sales?state=forbidden&ask=proposal", texts: [NOT_ADMIN] },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-2.4 많음": {
    previews: [
      {
        url: "/sales?ask=three",
        texts: ["겨울 시즌 검색", "재방문 유도", "브랜드 키워드"],
      },
    ],
  },
  "SC-2.4 긴 문자열": {
    previews: [
      {
        url: "/sales?ask=long",
        texts: ["브랜드 A1 겨울 시즌 한정 협업 라인"],
      },
    ],
  },
  "SC-10 기본": {
    previews: [
      {
        url: "/agent",
        texts: ["이번 주 광고비가 늘어난 곳은?", "결정한 사람", "실행 결과"],
        aria: ["에이전트 기록"],
      },
      {
        url: "/agent?run=executed",
        texts: ["단계", "급증 찾기", "매체 요청 ID", "ad-g-7f3c2a91"],
      },
    ],
    real: ["test/e2e/agent.test.mjs › T-88"],
  },
  "SC-10 로딩": {
    previews: [
      { url: "/agent?state=loading", texts: ["에이전트 기록"], busy: true },
    ],
  },
  "SC-10 빈": {
    previews: [
      {
        url: "/agent?state=empty",
        texts: ["아직 AI에게 물은 적이 없습니다", "통합 매출로"],
      },
      {
        url: "/agent?run=empty",
        texts: ["기준을 넘은 캠페인이 없어 제안 · 결정 · 실행 단계가 없습니다"],
      },
    ],
  },
  "SC-10 오류": {
    previews: [
      {
        url: "/agent?state=error",
        texts: ["불러오지 못했습니다", "다시 시도"],
      },
      { url: "/agent?run=error", texts: ["기록을 불러오지 못했습니다"] },
    ],
  },
  "SC-10 거절": {
    previews: [
      { url: "/agent?run=missing", texts: ["기록을 찾을 수 없습니다"] },
    ],
    real: ["test/e2e/agent.test.mjs › T-88"],
  },
  "SC-10 성공 + 경고": {
    previews: [
      {
        url: "/agent",
        texts: ["결과를 모르는 실행 1건이 있습니다", "그 실행 보기"],
      },
      { url: "/agent?run=unknown", texts: ["결과 확인"] },
    ],
  },
  "SC-10 권한 없음": {
    previews: [
      { url: "/agent?state=forbidden", texts: ["조회자로 보고 있습니다"] },
      { url: "/agent?state=forbidden&run=unknown", texts: [NOT_ADMIN] },
    ],
  },
  "SC-10 데모 상태": {
    previews: [
      { url: "/agent", texts: ["모의", "실제"] },
      {
        url: "/agent?run=live",
        texts: ["실제 AI", "입력 18,234 · 출력 412 토큰"],
      },
    ],
  },
  "SC-10 긴 문자열": {
    previews: [
      {
        url: "/agent?state=long",
        texts: ["해외 직구 전용관을 빼고 매체 G · M을 함께 봐 줘"],
      },
      {
        url: "/agent?state=long&run=long",
        texts: ["브랜드 A1 겨울 시즌 한정 협업 라인"],
      },
    ],
  },
  "SC-10 많음": {
    previews: [{ url: "/agent?state=many", texts: ["/ 137건"] }],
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
        texts: [
          "켰습니다. 사고를 정한 횟수만큼 내면 꺼지고, 내지 못해도 30분 뒤 자동으로 꺼집니다.",
        ],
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
          "판매 곳마다 값과 적용 시작일을 넣고 저장하십시오.",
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
        texts: ["저장하지 못했습니다", "0 이상 100 미만으로 넣으십시오"],
      },
      {
        url: "/settings/costs?tab=targets&state=rejected",
        texts: ["저장하지 못했습니다", "0보다 큰 정수로 넣으십시오."],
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
      { url: "/connections", texts: ["자동 멈춤"] },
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
      {
        url: "/connections/reconnect?state=auth",
        texts: ["인증 정보가 맞지 않습니다"],
      },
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
          "연속 3번 끝내 실패해 자동으로 멈췄습니다",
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
        texts: ["모두 읽음 처리했습니다"],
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
        texts: ["찾을 수 없습니다 — 주소의 수신함 키를 확인하십시오"],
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

  // ── SC-11 입금 대조 · SC-11.1 한 건 · SC-11.2 처리 · 되돌리기 · SC-11.3 이어 붙이기 · SC-6.7 통장 연결(뒤 순서 13-E —
  //    견본 app/layout-preview/recon/samples.ts · app/layout-preview/connections/new/bank/page.tsx)
  "SC-11 기본": {
    previews: [
      {
        url: "/recon",
        texts: [
          "정산서 지급액 합",
          "맞은 입금 합",
          "불일치 건수",
          "차액 합",
          "불일치 7",
          "마지막으로 받은 시각 — 은행",
          "금액 다름",
          "입금 없음",
          "정산서 없는 입금",
          "중복 입금",
          "확인 필요",
        ],
        aria: ["대조 건"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-98 화면(13-E)"],
  },
  "SC-11 로딩": {
    previews: [
      { url: "/recon?state=loading", texts: ["입금 대조"], busy: true },
    ],
  },
  "SC-11 빈": {
    previews: [
      {
        url: "/recon?state=empty",
        texts: ["아직 대조할 입금이 없습니다", "통장 연결하기"],
      },
      {
        url: "/recon?state=filtered",
        texts: ["이 조건에 맞는 건이 없습니다"],
      },
    ],
  },
  "SC-11 오류": {
    previews: [
      {
        url: "/recon?state=error",
        texts: ["대조 건을 불러오지 못했습니다", "다시 시도"],
      },
    ],
  },
  "SC-11 거절": {
    previews: [
      {
        url: "/recon?state=rejected",
        texts: ["기간은 90일까지 고를 수 있습니다", "최근 30일로 되돌렸습니다"],
      },
    ],
  },
  "SC-11 성공 + 경고": {
    previews: [
      {
        url: "/recon",
        texts: [
          "정산서 O — 3일째 받지 못했습니다",
          "모의몰 O 건이 「기다림」에 남아 있을 수 있습니다",
        ],
      },
      {
        url: "/recon?state=many",
        texts: ["정산서 4곳을 받지 못했습니다", "정산서 P — 4일째"],
      },
    ],
  },
  "SC-11 권한 없음": {
    previews: [
      {
        url: "/recon?state=forbidden",
        texts: ["조회자로 보고 있습니다", "CSV 내려받기"],
      },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-11 많음": {
    previews: [
      { url: "/recon?state=many", texts: ["불일치 64"], aria: ["대조 건 쪽"] },
    ],
  },
  "SC-11 긴 문자열": {
    previews: [
      {
        url: "/recon?state=long",
        texts: ["브랜드 A1 겨울 시즌 한정 협업 라인"],
      },
    ],
  },
  "SC-11.1 기본": {
    previews: [
      {
        url: "/recon?drawer=diff",
        texts: [
          "판매액",
          "이어진 입금",
          "정산서 줄 비교 — 다른 줄 3개",
          "수수료 비교",
          "건 기록",
          "처리",
        ],
      },
      { url: "/recon?drawer=missing", texts: ["이어 붙이기"] },
    ],
    real: ["test/db/recon.test.mjs › T-98 화면(13-E)"],
  },
  "SC-11.1 로딩": {
    previews: [{ url: "/recon?drawer=loading", busy: true }],
  },
  "SC-11.1 빈": {
    previews: [
      {
        url: "/recon?drawer=missing",
        texts: [
          "이어진 입금이 없습니다",
          "수수료율을 넣지 않아 셈하지 않았습니다",
        ],
      },
    ],
  },
  "SC-11.1 오류": {
    previews: [
      {
        url: "/recon?drawer=error",
        texts: ["대조 건을 불러오지 못했습니다", "다시 시도"],
      },
    ],
  },
  "SC-11.1 거절": {
    previews: [{ url: "/recon?drawer=notfound", texts: ["찾을 수 없습니다"] }],
    real: ["test/db/recon.test.mjs › T-98 화면(13-E)"],
  },
  "SC-11.1 성공": {
    previews: [
      {
        url: "/recon?drawer=resolved",
        texts: ["처리함 — 수수료 조정 · 「12월부터 수수료율 11.2%", "되돌리기"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-96"],
  },
  "SC-11.1 성공 + 경고": {
    previews: [
      {
        url: "/recon?drawer=manual",
        texts: ["지급 예정일보다 1영업일 늦게 들어왔습니다"],
      },
      {
        url: "/recon?drawer=missing",
        texts: ["지급 예정일에서 4영업일이 지났습니다"],
      },
    ],
  },
  "SC-11.1 권한 없음": {
    previews: [
      { url: "/recon?state=forbidden&drawer=manual", texts: [NOT_ADMIN] },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-11.1 많음": {
    previews: [
      {
        url: "/recon?drawer=manual",
        texts: ["떼기", "정산서 2건", "정산서 줄 비교 — 다른 줄 12개"],
      },
    ],
  },
  "SC-11.2 기본": {
    previews: [
      {
        url: "/recon?drawer=resolve",
        texts: ["불일치 건 처리", "대상 지급액", "까닭", "메모", "처리함"],
      },
      {
        url: "/recon?drawer=undo",
        texts: [
          "처리를 되돌리시겠습니까?",
          "처리한 까닭",
          "처리한 사람",
          "관리자 A",
        ],
      },
    ],
  },
  "SC-11.2 로딩": {
    previews: [
      { url: "/recon?drawer=resolve-pending", busy: true },
      { url: "/recon?drawer=undo-pending", busy: true },
    ],
  },
  "SC-11.2 오류": {
    previews: [
      {
        url: "/recon?drawer=resolve-failed",
        texts: ["처리하지 못했습니다", "고른 까닭 · 메모는 그대로 있습니다"],
      },
      { url: "/recon?drawer=undo-error", texts: ["되돌리지 못했습니다"] },
    ],
  },
  "SC-11.2 거절": {
    previews: [
      {
        url: "/recon?drawer=resolve-invalid",
        texts: ["까닭을 고르십시오", "메모를 1 – 200자로 적으십시오"],
      },
      {
        url: "/recon?drawer=undo-conflict",
        texts: ["처리한 건이 아닙니다 — 그사이 되돌렸습니다"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-97"],
  },
  "SC-11.2 성공": {
    previews: [
      {
        url: "/recon?drawer=resolved-done",
        texts: ["처리했습니다", "「처리함」 탭으로 옮겼습니다"],
      },
      {
        url: "/recon?drawer=undo-done",
        texts: ["되돌렸습니다 — 다시 「불일치」에 있습니다"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-96"],
  },
  "SC-11.2 권한 없음": {
    previews: [
      { url: "/recon?state=forbidden&drawer=resolve", texts: [NOT_ADMIN] },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-11.2 긴 문자열": {
    previews: [{ url: "/recon?drawer=resolve-long", texts: ["198 / 200"] }],
  },
  "SC-11.3 기본": {
    previews: [
      {
        url: "/recon?drawer=link",
        texts: [
          "맞출 입금",

          "고른 합계(2건)",
          "남는 차액",
          "금액이 맞습니다",
          "이어 붙이기",
        ],
        aria: ["후보", "후보 찾기"],
      },
      {
        url: "/recon?drawer=link-missing",
        texts: ["맞출 정산서", "고른 합계(1건)"],
      },
    ],
  },
  "SC-11.3 로딩": {
    previews: [{ url: "/recon?drawer=link-pending", busy: true }],
  },
  "SC-11.3 빈": {
    previews: [
      {
        url: "/recon?drawer=link-empty",
        texts: ["짝 없는 후보가 없습니다", "후보를 고르십시오"],
      },
    ],
  },
  "SC-11.3 오류": {
    previews: [
      {
        url: "/recon?drawer=link-failed",
        texts: ["이어 붙이지 못했습니다", "후보를 새로 읽었습니다"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-97"],
  },
  "SC-11.3 거절": {
    previews: [
      {
        url: "/recon?drawer=link-one",
        texts: [
          "남는 차액 +811,500원",
          "이어 붙이면 「금액 다름」으로 남아 처리할 수 있습니다",
          "+ 차이 처리",
        ],
      },
    ],
  },
  "SC-11.3 성공": {
    previews: [
      {
        url: "/recon?drawer=link-done",
        texts: ["이어 붙였습니다 — 다시 셈했습니다", "맞음(사람)"],
      },
    ],
    real: ["test/db/recon.test.mjs › T-96"],
  },
  "SC-11.3 권한 없음": {
    previews: [
      { url: "/recon?state=forbidden&drawer=link", texts: [NOT_ADMIN] },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-11.3 많음": {
    previews: [
      {
        url: "/recon?drawer=link-many",
        texts: ["정산서는 10건까지 고를 수 있습니다", "고른 합계(10건)"],
      },
    ],
  },
  "SC-6.7 기본": {
    previews: [
      {
        url: "/connections/new/bank",
        texts: ["은행 통장 연결", "모의은행 K", "모의 계정 · 시드 값으로 채움"],
        aria: ["은행"],
      },
      {
        url: "/connections/new/bank?state=auth-filled",
        texts: [
          "모의은행 K 빠른조회 로그인",
          "빠른조회 아이디",
          "사업자등록번호",
        ],
      },
      {
        url: "/connections/new/bank?state=accounts",
        texts: [
          "모의은행 K — 계좌 고르기",
          "정산 받는 통장",
          "무엇을 받습니까",
        ],
      },
    ],
    real: ["test/db/recon.test.mjs › SC-6.7 통장 연결"],
  },
  "SC-6.7 로딩": {
    previews: [
      { url: "/connections/new/bank?state=loading", busy: true },
      {
        url: "/connections/new/bank?state=auth",
        texts: ["시드 값을 받는 중"],
        busy: true,
      },
      { url: "/connections/new/bank?state=auth-pending", busy: true },
      { url: "/connections/new/bank?state=accounts-pending", busy: true },
    ],
  },
  "SC-6.7 빈": {
    previews: [
      {
        url: "/connections/new/bank?state=none",
        texts: ["찾는 은행이 없습니까?"],
      },
      {
        url: "/connections/new/bank?state=accounts-none",
        texts: ["이 인증으로 볼 수 있는 계좌가 없습니다"],
      },
    ],
  },
  "SC-6.7 오류": {
    previews: [
      {
        url: "/connections/new/bank?state=error",
        texts: ["불러오지 못했습니다", "다시 시도"],
      },
      {
        url: "/connections/new/bank?state=auth-unreachable",
        texts: ["은행에 닿지 못했습니다"],
      },
      {
        url: "/connections/new/bank?state=accounts-failed",
        texts: ["연결하지 못했습니다", "고른 계좌 · 시작일은 그대로 있습니다"],
      },
    ],
  },
  "SC-6.7 거절": {
    previews: [
      {
        url: "/connections/new/bank?state=unavailable",
        texts: ["데모에서는 모의은행 K만 연결할 수 있습니다"],
      },
      {
        url: "/connections/new/bank?state=auth-rejected",
        texts: ["인증하지 못했습니다"],
      },
      {
        url: "/connections/new/bank?state=accounts-invalid",
        texts: ["계좌를 하나 이상 고르십시오"],
      },
      {
        url: "/connections/new/bank?state=lost",
        texts: ["인증이 풀렸습니다 — 은행을 다시 고르십시오"],
      },
      {
        url: "/connections/new/bank?state=noaccount",
        texts: ["모의은행 K 계정이 없습니다"],
      },
    ],
    real: ["test/db/recon.test.mjs › SC-6.7 통장 연결"],
  },
  "SC-6.7 성공": {
    previews: [
      { url: "/connections", texts: ["모의은행 K · 고객사 전체", "은행 통장"] },
    ],
    real: ["test/db/recon.test.mjs › SC-6.7 통장 연결"],
  },
  "SC-6.7 권한 없음": {
    previews: [
      {
        url: "/connections/new/bank?state=forbidden",
        texts: [NOT_ADMIN, "연결 추가 · 파일 올리기 · 다시 연결"],
      },
    ],
    real: [
      "test/e2e/auth.test.mjs › 허용 목록(VIEWER_ACTIONS) 밖은 모두 FORBIDDEN",
    ],
  },
  "SC-6.7 많음": {
    previews: [
      { url: "/connections/new/bank", texts: ["모의은행 G"] },
      {
        url: "/connections/new/bank?state=accounts-many",
        texts: ["브랜드 A2 수납 통장 6"],
      },
    ],
  },

  // ── SC-12 운영 지표(뒤 순서 14-D — 견본 app/layout-preview/collect/metrics/samples.ts)
  "SC-12 기본": {
    previews: [
      {
        url: "/collect/metrics",
        texts: [
          "최근 7일",
          "실패율",
          "처리 건수",
          "걸린 시간 · 중앙값",
          "걸린 시간 · p95",
          "건 보기 ›",
          "실패 = 지금 끝내 실패 상태인 작업",
          "날별 작업 수",
          "날별 걸린 시간",
          "곳별",
          "끝내 실패",
          "재시도 대기",
        ],
        aria: ["곳별 운영 지표", "이 기간 지표"],
      },
    ],
  },
  "SC-12 로딩": {
    previews: [
      {
        url: "/collect/metrics?state=loading",
        texts: ["운영 지표"],
        busy: true,
      },
    ],
  },
  "SC-12 빈": {
    previews: [
      {
        url: "/collect/metrics?state=empty",
        texts: ["이 기간에 수집 실행이 없습니다", "끝난 작업 없음"],
      },
    ],
  },
  "SC-12 오류": {
    previews: [
      {
        url: "/collect/metrics?state=error",
        texts: ["지표를 불러오지 못했습니다", "다시 시도"],
      },
    ],
  },
  "SC-12 거절": {
    previews: [
      {
        url: "/collect/metrics?state=rejected",
        texts: ["기간은 90일까지 고를 수 있습니다", "최근 7일로 되돌렸습니다"],
      },
    ],
  },
  "SC-12 성공 + 경고": {
    previews: [
      {
        url: "/collect/metrics",
        texts: [
          "끝나지 않은 작업 3개는 셈에 넣지 않았습니다",
          "수집 로그 보기",
        ],
      },
    ],
  },
  "SC-12 권한 없음": {
    previews: [
      { url: "/collect/metrics?state=forbidden", texts: ["실패율", "곳별"] },
    ],
  },
  "SC-12 많음": {
    previews: [
      {
        url: "/collect/metrics?state=many",
        texts: ["모의은행 K", "정산서 L"],
        aria: ["곳별 운영 지표"],
      },
    ],
  },
  "SC-12 긴 문자열": {
    previews: [
      {
        url: "/collect/metrics?state=long",
        texts: ["해외 직구 전용관 제외 · 온라인 단독 판매 계정"],
      },
    ],
  },
}
