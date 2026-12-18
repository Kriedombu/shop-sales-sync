// 시안 SC-1 로그인 — 배치 여러 벌(stack · grouped · center · cards · aside · tabs · table — 근거는 screens/login.tsx 머리말)
import { notFound } from "next/navigation"
import { isLoginLayout, LoginScreen } from "../../../../sian/screens/login"

export default async function PaletteLoginLayoutPage({
  params,
}: {
  params: Promise<{ layout: string }>
}) {
  const { layout } = await params
  if (!isLoginLayout(layout)) notFound()
  return <LoginScreen layout={layout} />
}
