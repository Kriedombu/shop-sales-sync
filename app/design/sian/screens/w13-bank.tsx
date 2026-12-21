"use client"

// W13 시안 — 통장 연결(SC-6.7): ② 은행 고르기 → ③ 빠른조회 로그인(가운데 창) → ④ 계좌 · 기간 → 연결 목록의 통장 줄 · 은행 계정 상세.
// 구조는 와이어프레임 W13e(app/design/wire/connections/new/bank* · connections/bank), 모양은 W8 시안의 SC-6.1 연결 추가 흐름 그대로
// (곳 타일 격자 · 단계 표시 본문 맨 위 · 셸 안 입력은 FormPage). 은행은 상표 대신 첫 글자 원(Avatar)
// 지금 판에 없는 꼴: 링크 타일의 비활성(데모에서 쓸 수 없는 은행) → 설명 글로 알림(디자인 시스템 요청 후보)
import {
  Alert,
  Avatar,
  CheckboxGroup,
  DateField,
  DetailList,
  EmptyState,
  Field,
  FormDialog,
  FormPage,
  LinkCard,
  LinkTiles,
  PasswordField,
  Prose,
  SearchField,
  SectionHead,
  Stack,
  Stepper,
} from "kriedombu-ui"
import type { ViewState } from "../states"
import { BANK_ACCOUNTS, BANK_STEP_NAMES, BANKS } from "../w13-data"
import { ConnectionDetailScreen, ConnectionsScreen } from "./connections"
import { NotApplicable, RetryBlock, ViewerNotice, noop } from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }
type StepState = "done" | "now" | "error" | "todo"

const STEPS = (now: number, error = false) =>
  BANK_STEP_NAMES.map((label, i) => ({
    id: String(i),
    label,
    state: (i < now
      ? "done"
      : i === now
        ? error
          ? "error"
          : "now"
        : "todo") as StepState,
  }))

const VIEWER_BANK = <ViewerNotice what="통장 연결" />
const LONG_BANK = "모의은행 K 기업 뱅킹 빠른조회 · 정산 대금 전용 계좌 묶음"

/** ② 은행 고르기 — 검색 맨 위 · 은행 타일 격자(데모는 모의은행 K만) */
export function BankPickSian({ base, state: s }: Props) {
  const list =
    s === "empty"
      ? []
      : s === "many"
        ? [
            ...BANKS,
            ...BANKS.map((b) => ({
              ...b,
              id: `${b.id}2`,
              name: `${b.name} 저축`,
              demo: false,
            })),
          ]
        : BANKS
  return (
    <FormPage
      layout="one"
      width="wide"
      header={{
        title: "은행 통장 연결",
        description: "입금 대조에 쓸 통장의 은행을 고르세요",
      }}
      secondaryActions={[{ label: "뒤로", href: `${base}/connections/new` }]}
      notice={
        s === "forbidden" ? (
          VIEWER_BANK
        ) : s === "success" || s === "rejected" ? (
          <NotApplicable
            state={s}
            reason="고르기만 하는 단계입니다. 인증 결과는 다음 단계(빠른조회 로그인)에 보입니다."
          />
        ) : undefined
      }
      {...(s === "loading"
        ? { loading: { label: "은행 목록을 불러오는 중" } }
        : {})}
    >
      <Stepper label="연결 추가 단계" steps={STEPS(1)} />
      {s === "error" ? (
        <RetryBlock title="은행 목록을 불러오지 못했습니다" />
      ) : (
        <Stack gap="card">
          <SearchField label="은행 찾기" placeholder="은행 이름" />
          {list.length === 0 ? (
            <EmptyState
              variant="line"
              title="찾는 은행이 없나요? — 데모에서는 모의은행 K만 연결할 수 있습니다"
            />
          ) : (
            <LinkTiles aria-label="은행">
              {list.map((b) => (
                <LinkCard
                  key={b.id}
                  layout="tile"
                  href={
                    b.demo
                      ? `${base}/connections/new/bank/auth`
                      : `${base}/connections/new/bank`
                  }
                  icon={
                    <Avatar name={b.name.replace("모의은행 ", "")} size="sm" />
                  }
                  title={s === "long" && b.demo ? LONG_BANK : b.name}
                  description={
                    b.demo
                      ? "모의 계정 · 시드 값으로 채움"
                      : "데모에서 쓸 수 없음"
                  }
                />
              ))}
            </LinkTiles>
          )}
        </Stack>
      )}
    </FormPage>
  )
}

/** ③ 인증 — 가운데 창 「빠른조회 로그인」(와이어프레임 판정 W13-21 1안) · 데모는 시드 값이 채워져 있음 */
export function BankAuthSian(p: Props) {
  const s = p.state
  if (s === "forbidden" || s === "empty" || s === "many" || s === "success")
    return (
      <>
        <Stack gap="card">
          <NotApplicable
            state={s}
            reason={
              s === "forbidden"
                ? "조회자는 통장 연결을 시작할 수 없어 이 창이 열리지 않습니다."
                : s === "success"
                  ? "인증이 맞으면 창이 닫히고 「계좌 · 기간」 단계로 넘어갑니다."
                  : "인증 칸은 은행마다 정해져 있습니다."
            }
          />
        </Stack>
        <BankPickSian {...p} state={s === "forbidden" ? s : "base"} />
      </>
    )
  return (
    <>
      <BankPickSian {...p} state="base" />
      <FormDialog
        defaultOpen
        title={
          s === "long" ? `${LONG_BANK} 로그인` : "모의은행 K 빠른조회 로그인"
        }
        submitLabel="인증"
        cancel="취소"
        pendingLabel="인증하는 중"
        isPending={s === "loading"}
        error={
          s === "rejected"
            ? {
                title: "인증하지 못했습니다",
                detail:
                  "빠른조회 아이디나 비밀번호가 틀립니다. 은행 누리집에서 빠른조회 가입을 확인하세요.",
              }
            : s === "error"
              ? {
                  title: "은행에 닿지 못했습니다",
                  detail: "잠시 뒤 다시 시도하세요. 넣은 값은 그대로 있습니다.",
                }
              : null
        }
        onSubmit={noop}
      >
        <Stack gap="item">
          <Field
            label="빠른조회 아이디"
            defaultValue="demo-k-0418"
            isRequired
          />
          <PasswordField
            label="빠른조회 비밀번호"
            autoComplete="current-password"
            defaultValue="demo-pass"
            isRequired
            {...(s === "rejected" ? { isInvalid: true } : {})}
          />
          <Field
            label="사업자등록번호"
            defaultValue="000-00-00000"
            description="데모 계정의 시드 값입니다"
            isRequired
          />
          <Prose>
            <p>
              <small>
                데모: 실제 은행에 연결하지 않습니다. 인증하면 고른 계좌의 거래
                내역 조회에 동의합니다.
              </small>
            </p>
          </Prose>
        </Stack>
      </FormDialog>
    </>
  )
}

/** ④ 계좌 · 기간 — 계좌 여러 개 고르기 + 거래 내역 받을 시작일 · 「연결」 → 연결 목록의 새 통장 줄 */
export function BankAccountsSian({ base, state: s }: Props) {
  const accounts =
    s === "empty"
      ? []
      : s === "many"
        ? [
            ...BANK_ACCOUNTS,
            ...Array.from({ length: 6 }, (_, i) => ({
              id: `x${i}`,
              nick: `거래처 ${i + 1} 입금 통장`,
              masked: `****${String(2200 + i * 37)}`,
            })),
          ]
        : BANK_ACCOUNTS
  return (
    <form
      aria-label="통장 연결 — 계좌 · 기간"
      method="post"
      onSubmit={(e) => e.preventDefault()}
    >
      <FormPage
        header={{
          title:
            s === "long"
              ? `${LONG_BANK} — 계좌 고르기`
              : "모의은행 K — 계좌 고르기",
          description: "대조할 통장과 거래 내역을 받을 시작일을 고르세요",
        }}
        primaryAction={{
          label: "연결",
          type: "submit",
          ...(s === "loading" ? { isPending: true } : {}),
          ...(s === "empty" ? { isDisabled: true } : {}),
        }}
        secondaryActions={[
          { label: "뒤로", href: `${base}/connections/new/bank` },
        ]}
        aside={
          <Stack gap="item">
            <SectionHead title="무엇을 받나요" level={2} />
            <DetailList
              items={[
                {
                  label: "받는 것",
                  value:
                    "고른 계좌의 입금 거래 — 날짜 · 금액 · 입금자 표기 · 적요",
                },
                { label: "받지 않는 것", value: "출금 · 잔액 · 다른 계좌" },
                {
                  label: "주기",
                  value:
                    "하루 두 번(06시 · 18시) — 처음에는 시작일부터 오늘까지",
                },
              ]}
            />
          </Stack>
        }
        notice={
          s === "forbidden" ? (
            VIEWER_BANK
          ) : s === "error" ? (
            <Alert
              tone="danger"
              title="연결하지 못했습니다"
              description="잠시 뒤 다시 시도하세요. 고른 계좌 · 시작일은 그대로 있습니다."
            />
          ) : s === "success" ? (
            <NotApplicable
              state={s}
              reason="연결하면 따로 완료 화면 없이 연결 목록으로 돌아가 새 통장 줄이 보입니다(은행 계정 시안의 「성공」)."
            />
          ) : undefined
        }
      >
        <Stepper label="연결 추가 단계" steps={STEPS(3, s === "rejected")} />
        {accounts.length === 0 ? (
          <EmptyState
            variant="line"
            title="이 인증으로 볼 수 있는 계좌가 없습니다"
            description="빠른조회에 계좌를 등록했는지 은행 누리집에서 확인하세요."
          />
        ) : (
          <CheckboxGroup
            label="계좌"
            isRequired
            options={accounts.map((a, i) => ({
              value: a.id,
              label:
                s === "long" && i === 0
                  ? "정산 받는 통장 — 모의몰 P · C · O · L 정산 대금과 광고비 환급을 함께 받는 계좌"
                  : a.nick,
              help: a.masked,
            }))}
            defaultValue={s === "rejected" ? [] : ["4097"]}
            {...(s === "rejected"
              ? { errorMessage: "계좌를 하나 이상 고르세요" }
              : {})}
          />
        )}
        <DateField
          label="거래 내역 받을 시작일"
          isRequired
          defaultValue="2026-09-23"
          minValue="2026-09-23"
          maxValue="2026-12-22"
          description="최대 90일 전까지"
        />
      </FormPage>
    </form>
  )
}

const BANK_ROW = {
  id: "bank-k",
  name: "모의은행 K · 고객사 전체 · ****4097",
  kind: "은행 통장",
  every: "하루 두 번",
  last: "12.22 06:00",
  next: "12.22 18:00",
  state: "ok" as const,
}

/** 연결 목록의 통장 줄 — 브랜드 「고객사 전체」 */
export function BankListSian(p: Props) {
  return (
    <ConnectionsScreen
      {...p}
      extraRows={
        p.state === "success"
          ? [{ ...BANK_ROW, last: "—", next: "처음 받는 중", state: "running" }]
          : [BANK_ROW]
      }
    />
  )
}

/** 은행 계정 상세 — 다른 곳과 같은 상세(개요 · 수집 기록 · 설정) */
export function BankAccountSian(p: Props) {
  return (
    <ConnectionDetailScreen
      {...p}
      head={{
        title: "모의은행 K · 고객사 전체",
        meta: "통장 ****4097 → 고객사 A DB · 하루 두 번(06시 · 18시)",
      }}
    />
  )
}
