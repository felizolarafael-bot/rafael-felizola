"use server"

import { headers } from "next/headers"
import { clearEditionCache } from "@/lib/edition"

export async function refreshEdition(): Promise<{ ok: boolean }> {
  const headerList = await headers()
  const site = headerList.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "none") return { ok: false }
  if (!site) {
    const origin = headerList.get("origin")
    if (!origin || origin === "null") return { ok: false }
  }
  clearEditionCache()
  return { ok: true }
}
