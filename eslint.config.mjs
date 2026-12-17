import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"
import { kuiLint } from "kriedombu-ui/eslint"

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "coverage/**"] },
  ...nextVitals,
  ...nextTs,
  // kriedombu-ui 컴포지션 린트는 끝에 붙인다(패키지 문서)
  ...kuiLint,
]

export default config
