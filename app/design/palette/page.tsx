import { redirect } from "next/navigation"
import { paletteBase } from "./config"

export default function PaletteIndex() {
  redirect(paletteBase("p1"))
}
