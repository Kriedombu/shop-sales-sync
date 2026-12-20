"use client"
// 브라우저가 그대로 보내는 폼(로그인 · 초대로 들어오기)의 처리 중 — 상태 명세 SC-1 로딩(docs/spec/screens.md):
// 누른 버튼만 「들어가는 중」 · 두 번 보낼 수 없음(다른 버튼은 비활성 · 두 번째 제출은 막음).
// 처리 중 표시는 제출이 정해진 뒤(setTimeout)에 바꾼다 — 같은 이벤트 안에서 버튼을 바꾸면 누른 버튼의 name · value가 빠질 수 있다.
// 뒤로 가기로 돌아온 쪽(bfcache)은 처리 중을 푼다
import { Button, type ButtonProps } from "kriedombu-ui"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

const SUBMIT = "submit"
const Pending = createContext<string | null>(null)

export function PendingForm({
  action,
  children,
}: {
  action: string
  children: ReactNode
}) {
  const [pending, setPending] = useState<string | null>(null)
  const sent = useRef(false)
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      sent.current = false
      setPending(null)
    }
    window.addEventListener("pageshow", reset)
    return () => window.removeEventListener("pageshow", reset)
  }, [])
  return (
    <form
      action={action}
      method="post"
      onSubmit={(e) => {
        if (sent.current) {
          e.preventDefault()
          return
        }
        sent.current = true
        const by = (e.nativeEvent as SubmitEvent).submitter
        const key =
          by instanceof HTMLButtonElement && by.value ? by.value : SUBMIT
        setTimeout(() => setPending(key), 0)
      }}
    >
      <Pending value={pending}>{children}</Pending>
    </form>
  )
}

/** PendingForm 안의 제출 버튼 — value가 같은 버튼만 처리 중 글을 보인다(kui가 두 글을 겹쳐 폭을 고정) */
export function PendingButton({
  value,
  pendingLabel,
  children,
  ...rest
}: Omit<
  ButtonProps,
  "type" | "isPending" | "isDisabled" | "showPendingLabel"
> & {
  pendingLabel: string
  value?: string
}) {
  const pending = useContext(Pending)
  const mine = pending !== null && pending === (value ?? SUBMIT)
  return (
    <Button
      {...rest}
      type="submit"
      value={value}
      isPending={mine}
      isDisabled={pending !== null && !mine}
      pendingLabel={pendingLabel}
      showPendingLabel
    >
      {children}
    </Button>
  )
}
