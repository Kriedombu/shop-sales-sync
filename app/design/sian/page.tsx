import { redirect } from "next/navigation"
import { sianBase } from "./config"

export default function SianIndex() {
  redirect(sianBase("a"))
}
