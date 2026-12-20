"use client"

// W8 시안 — 쪽 위에 뜨는 창 · 서랍(SC-2.1 · SC-2.2 · SC-2.3 · SC-3.1 - SC-3.4). 구조는 와이어프레임 W8(app/design/wire/*), 모양은 시안 B · 팔레트 2
// 상태: 기본 · 로딩(보내는 중) · 거절(칸 아래 까닭) · 오류(창 안 알림) · 긴 문자열은 창 안에서 · 성공은 창이 닫히고 그 쪽 위 알림 ·
// 권한 없음은 창을 열 수 없음(그 쪽의 조회자 문구) · 빈 · 많음은 창에 따라 「해당 없음」
// 창 · 서랍 안은 패널을 겹치지 않는다(카드 안 카드 — 만들 때 kui v0.10.0은 창 안 패널이 평평해지지 않았음 · 협업 K-6은 v0.12.0에서 고쳐짐)
import { useState, type ReactNode } from "react"
import {
  Alert,
  Button,
  Checkbox,
  CheckboxGroup,
  ConfirmDialog,
  DateRangePicker,
  DetailList,
  DisclosureGroup,
  DisclosureItem,
  Drawer,
  FormDialog,
  IconButton,
  List,
  ListRow,
  Prose,
  RadioGroup,
  SectionHead,
  Select,
  Stack,
  TextArea,
} from "kriedombu-ui"
import { ArrowDown, ArrowUp } from "lucide-react"
import CollectScreen from "./collect"
import SalesScreen from "./sales"
import { LONG } from "../data"
import type { ViewState } from "../states"
import { TILE_CHOICES, TILE_DEFS } from "../w8-data"
import { NotApplicable } from "./parts"

type Props = { base: string; table: "card" | "flush"; state: ViewState }

/** 창이 닫히는 상태 — 성공(쪽 위 알림) · 권한 없음(창을 열 수 없음) · 로딩은 쪽이 아직 없음 */
const closed = (s: ViewState) =>
  s === "success" || s === "forbidden" || s === "loading"

/** 보낸 뒤 처리 중 — kui가 단추를 「…하는 중」으로 바꾸고 막는다 */
const pending = (s: ViewState) => s === "many"

/** 창 아래 깔리는 쪽의 상태 — 창이 열린 동안은 기본, 닫힌 상태는 그 상태 그대로 */
const under = (s: ViewState): ViewState => (closed(s) ? s : "base")

const PERIOD_MAX = { from: "2026-11-18", to: "2026-12-18" }

/** 기간 다시 수집 · 처음부터 다시 받기 · 실행 취소 · 내려받기가 깔고 여는 수집 로그 */
function OverCollect({
  p,
  done,
  children,
}: {
  p: Props
  done: { title: string; description: string }
  children: ReactNode
}) {
  return (
    <>
      <CollectScreen
        base={p.base}
        table={p.table}
        state={under(p.state)}
        done={done}
      />
      {closed(p.state) ? null : children}
    </>
  )
}

const DIALOG_ERROR = {
  title: "보내지 못했습니다",
  detail:
    "서버에 닿지 못했습니다. 잠시 뒤 다시 시도하세요. 넣은 값은 그대로 있습니다.",
}

/** SC-3.1 기간 다시 수집(W8-5 1안 — 곳 고르기가 기간 칸 위) */
export function RecollectSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  return (
    <OverCollect
      p={p}
      done={{
        title: "기간 다시 수집을 시작했습니다",
        description:
          "12월 1일 - 12월 18일 · 연결 3곳 · 작업 54개를 넣었습니다. 멈춘 곳 1곳은 건너뜁니다.",
      }}
    >
      <FormDialog
        isOpen={open}
        onOpenChange={setOpen}
        title="기간 다시 수집"
        submitLabel="다시 수집"
        pendingLabel="넣는 중"
        isPending={pending(s)}
        cancel="취소"
        error={s === "error" ? DIALOG_ERROR : null}
        onSubmit={(e) => e.preventDefault()}
      >
        {s === "empty" ? (
          <NotApplicable
            state={s}
            reason="연결이 하나도 없으면 「기간 다시 수집」 단추가 보이지 않습니다. 아래는 연결이 있을 때의 창입니다."
          />
        ) : null}
        <Select
          label="곳"
          options={[
            { value: "all", label: "모든 연결(3곳 · 멈춘 곳 1곳은 건너뜀)" },
            {
              value: "p",
              label: s === "long" ? LONG.channel : "모의몰 P · 브랜드 A1",
            },
            { value: "g", label: "매체 G · 브랜드 A1" },
          ]}
          defaultValue={s === "long" ? "p" : "all"}
        />
        <DateRangePicker
          label="기간"
          defaultValue={
            s === "rejected"
              ? { from: "2026-10-01", to: "2026-12-18" }
              : { from: "2026-12-01", to: "2026-12-18" }
          }
          minValue={PERIOD_MAX.from}
          maxValue={PERIOD_MAX.to}
        />
        {s === "rejected" ? (
          <Alert
            tone="danger"
            title="한 번에 31일까지 다시 받을 수 있습니다"
            description="고른 기간이 79일입니다. 끝일을 10월 31일까지로 줄이거나 두 번에 나눠 넣으세요."
          />
        ) : (
          <Prose>
            <p>
              넣을 작업 <strong>54개</strong> — 연결 3곳 × 18일. 받은 데이터는
              같은 주문을 고쳐 쓰고 두 번 넣지 않습니다.
            </p>
          </Prose>
        )}
      </FormDialog>
    </OverCollect>
  )
}

/** SC-3.2 처음부터 다시 받기(W8-6 1안 — 주색) */
export function ResyncSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  const name = s === "long" ? LONG.connection : "모의몰 P · 브랜드 A1"
  return (
    <OverCollect
      p={p}
      done={{
        title: "처음부터 다시 받기를 시작했습니다",
        description: `${name} — 지난 90일을 다시 받습니다. 받는 동안 숫자가 잠시 모자랄 수 있습니다.`,
      }}
    >
      <ConfirmDialog
        isOpen={open}
        onOpenChange={setOpen}
        title="처음부터 다시 받을까요?"
        tone="primary"
        icon={null}
        action="다시 받기"
        pendingLabel="넣는 중"
        isPending={pending(s)}
        cancel="취소"
        error={
          s === "error"
            ? DIALOG_ERROR
            : s === "rejected"
              ? {
                  title: "이미 받는 중입니다",
                  detail:
                    "이 연결은 지금 처음부터 다시 받는 중입니다. 끝난 뒤 다시 누르세요.",
                }
              : null
        }
        onConfirm={() => undefined}
        notes={[
          "넣은 데이터는 지우지 않고 같은 주문을 고쳐 씁니다",
          "작업이 많아 끝날 때까지 시간이 걸립니다(약 20분)",
        ]}
      >
        <Prose>
          <p>
            <strong>{name}</strong>의 지난 90일을 처음부터 다시 받습니다. 재개
            지점과 반영 기준을 버리고 첫 수집처럼 받습니다.
          </p>
        </Prose>
        {s === "empty" ? (
          <NotApplicable
            state={s}
            reason="받을 연결이 하나도 없으면 이 창을 열 수 없습니다."
          />
        ) : null}
      </ConfirmDialog>
    </OverCollect>
  )
}

/** SC-3.3 실행 취소 확인 — 위험 색 · 닫는 단추 「계속 진행」 */
export function CancelSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  return (
    <OverCollect
      p={p}
      done={{
        title: "실행을 취소했습니다",
        description:
          "기다리던 작업 12개를 뺐습니다. 받는 중이던 작업 2개는 지금 페이지를 마친 뒤 멈춥니다.",
      }}
    >
      <ConfirmDialog
        isOpen={open}
        onOpenChange={setOpen}
        title="이 실행을 취소할까요?"
        tone="danger"
        action="실행 취소"
        pendingLabel="취소하는 중"
        isPending={pending(s)}
        cancel="계속 진행"
        error={
          s === "error"
            ? DIALOG_ERROR
            : s === "rejected"
              ? {
                  title: "이미 끝난 실행입니다",
                  detail: "그 사이 실행이 끝나 취소할 작업이 없습니다.",
                }
              : null
        }
        onConfirm={() => undefined}
        notes={[
          "받은 데이터는 그대로 둡니다",
          "취소한 작업은 다시 돌리기로 이어 받을 수 있습니다",
        ]}
      >
        <DetailList
          items={[
            {
              label: "실행",
              value:
                s === "long"
                  ? LONG.runId
                  : "12월 18일 18:00 · 예약 · 작업 18개",
            },
            { label: "기다림", value: "12개 — 바로 뺍니다" },
            { label: "받는 중", value: "2개 — 지금 페이지를 마친 뒤 멈춥니다" },
          ]}
        />
        {s === "empty" ? (
          <NotApplicable
            state={s}
            reason="돌고 있는 실행이 없으면 「취소」가 보이지 않습니다."
          />
        ) : null}
      </ConfirmDialog>
    </OverCollect>
  )
}

/** SC-3.4 수집 로그 내려받기 — 「더보기」 메뉴에서 여는 창(기간 · 형식) */
export function DownloadSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  return (
    <OverCollect
      p={p}
      done={{
        title: "수집 로그를 내려받았습니다",
        description:
          "12월 12일 - 12월 18일 · 실행 14개 · 작업 252줄(CSV · UTF-8)",
      }}
    >
      <FormDialog
        isOpen={open}
        onOpenChange={setOpen}
        title="수집 로그 내려받기"
        submitLabel="내려받기"
        pendingLabel="만드는 중"
        isPending={pending(s)}
        cancel="취소"
        error={
          s === "error"
            ? {
                title: "파일을 만들지 못했습니다",
                detail: "잠시 뒤 다시 시도하세요.",
              }
            : null
        }
        onSubmit={(e) => e.preventDefault()}
      >
        <DateRangePicker
          label="기간"
          defaultValue={{ from: "2026-12-12", to: "2026-12-18" }}
          maxValue="2026-12-18"
        />
        <RadioGroup
          label="형식"
          options={[
            { value: "csv", label: "CSV(UTF-8 · 엑셀에서 열림)" },
            { value: "xlsx", label: "엑셀" },
          ]}
          defaultValue="csv"
        />
        <Checkbox defaultSelected>작업마다 한 줄(실행 요약만이면 끔)</Checkbox>
        {s === "empty" ? (
          <Alert
            tone="info"
            title="고른 기간에 실행이 없습니다"
            description="빈 파일 대신 머리 줄만 있는 파일을 받습니다."
          />
        ) : s === "rejected" ? (
          <Alert
            tone="danger"
            title="한 번에 92일까지 내려받을 수 있습니다"
            description="기간을 줄이세요."
          />
        ) : null}
      </FormDialog>
    </OverCollect>
  )
}

/** SC-2.2 지표 칸 고르기 · 순서 + SC-2.3 지표 정의(같은 창 · 접어 둠 — W8-4 1안은 SC-2 쪽 단추 자리) */
export function TilesSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  const on = TILE_CHOICES.filter((t) => t.on)
  return (
    <>
      <SalesScreen
        base={p.base}
        table={p.table}
        state={under(s)}
        done={{
          title: "지표 칸을 저장했습니다",
          description:
            "이 브라우저에서만 바뀝니다. 기본으로 되돌리기는 같은 창에 있습니다.",
        }}
      />
      {closed(s) ? null : (
        <FormDialog
          isOpen={open}
          onOpenChange={setOpen}
          title="지표 칸 고르기"
          submitLabel="저장"
          pendingLabel="저장하는 중"
          isPending={pending(s)}
          cancel="취소"
          error={s === "error" ? DIALOG_ERROR : null}
          footer={<Button variant="ghost">기본으로 되돌리기</Button>}
          onSubmit={(e) => e.preventDefault()}
        >
          <CheckboxGroup
            label="보일 칸(4개 - 8개)"
            options={TILE_CHOICES.map((t) => ({
              value: t.id,
              label:
                s === "long" && t.id === "roas_media"
                  ? "매체가 보고한 전환 매출 기준 광고 대비 매출(매체 G · 매체 M · 매체 K 합)"
                  : t.label,
            }))}
            defaultValue={on.map((t) => t.id)}
            columns={2}
            {...(s === "rejected"
              ? {
                  isInvalid: true,
                  errorMessage: "칸은 8개까지 고를 수 있습니다 — 하나를 끄세요",
                }
              : {})}
          />
          <Stack gap="item">
            <SectionHead
              title="순서"
              level={3}
              description="위 칸이 먼저 보입니다"
            />
            <List label="칸 순서" variant="flush" isOrdered>
              {on.slice(0, 4).map((t, i) => (
                <ListRow
                  key={t.id}
                  title={t.label}
                  meta={
                    <span>
                      <IconButton
                        label={`${t.label} 위로`}
                        icon={<ArrowUp />}
                        variant="ghost"
                        isDisabled={i === 0}
                      />
                      <IconButton
                        label={`${t.label} 아래로`}
                        icon={<ArrowDown />}
                        variant="ghost"
                      />
                    </span>
                  }
                />
              ))}
            </List>
          </Stack>
          <DisclosureGroup>
            <DisclosureItem id="defs" title="지표 정의 보기">
              <DetailList items={TILE_DEFS} />
            </DisclosureItem>
          </DisclosureGroup>
          {s === "empty" ? (
            <NotApplicable
              state={s}
              reason="칸 목록은 늘 있습니다. 데이터가 없어도 칸을 고를 수 있습니다."
            />
          ) : null}
        </FormDialog>
      )}
    </>
  )
}

/** SC-2.1 AI 질문 서랍 — 질문 · 답 쌓임은 평면(대화 부품 없음 — 협업 K-7) · W8-3 1안(피드백 · 기록 없음) */
export function AskSian(p: Props) {
  const [open, setOpen] = useState(true)
  const s = p.state
  return (
    <>
      <SalesScreen base={p.base} table={p.table} state={under(s)} />
      {s === "forbidden" || s === "loading" ? null : (
        <Drawer
          title="데이터에 질문하기"
          placement="right"
          size="panel"
          isOpen={open}
          onOpenChange={setOpen}
          closeLabel="닫기"
        >
          <Stack gap="card">
            <Alert
              tone="info"
              title="답은 이 고객사의 집계 데이터로만 만듭니다"
              description="숫자는 통합 매출과 같은 정의입니다. 답에 쓴 기간과 거르기를 함께 보여 줍니다."
            />
            {s === "empty" ? (
              <Stack gap="item">
                <SectionHead title="이렇게 물어보세요" level={3} />
                <List label="질문 예" variant="flush">
                  <ListRow
                    title="지난주 채널별 매출과 광고 대비 매출"
                    href="#"
                  />
                  <ListRow title="어제 매출이 줄어든 브랜드" href="#" />
                  <ListRow title="이번 달 목표 대비 진도" href="#" />
                </List>
              </Stack>
            ) : (
              <Stack gap="item">
                <SectionHead title="질문" level={3} />
                <Prose>
                  <p>
                    {s === "long"
                      ? "지난주 모의몰 P · 모의몰 O · 매체 G를 합쳐서 브랜드 A1 겨울 시즌 한정 협업 라인의 채널별 매출과 광고 대비 매출을 앞주와 견줘 줘. 해외 직구 전용관은 빼고."
                      : "지난주 채널별 매출과 광고 대비 매출을 알려 줘"}
                  </p>
                </Prose>
                <SectionHead
                  title="답"
                  level={3}
                  description="12월 11일 - 12월 17일 · 모든 브랜드 · 부가세 포함"
                />
                {s === "error" ? (
                  <Alert
                    tone="danger"
                    title="답을 만들지 못했습니다"
                    description="잠시 뒤 다시 물어보세요. 통합 매출 화면의 숫자는 그대로 볼 수 있습니다."
                  />
                ) : s === "rejected" ? (
                  <Alert
                    tone="warning"
                    title="이 데이터로는 답할 수 없는 질문입니다"
                    description="재고 · 방문자 수는 받지 않습니다. 매출 · 주문 · 광고비 · 비용으로 물어보세요."
                  />
                ) : (
                  <Prose>
                    <p>
                      지난주 매출은 <strong>91억 5,900만 원</strong>으로
                      앞주보다 7.5% 늘었습니다. 모의몰 P가 52억 1,400만
                      원(57%)으로 가장 크고, 광고 대비 매출은 우리 집계로
                      4.9배입니다.
                    </p>
                  </Prose>
                )}
              </Stack>
            )}
            <TextArea
              label="새 질문"
              rows={3}
              placeholder="예: 어제 매출이 줄어든 브랜드"
              {...(s === "many"
                ? { isDisabled: true, description: "답을 만드는 중입니다" }
                : {})}
            />
            <Button variant="primary" isPending={s === "many"}>
              질문하기
            </Button>
          </Stack>
        </Drawer>
      )}
    </>
  )
}
