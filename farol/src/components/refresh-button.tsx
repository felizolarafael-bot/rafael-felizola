"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { refreshEdition } from "@/app/actions"
import { Button } from "@/components/ui/button"

export function RefreshButton() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="no-print min-h-11 w-full rounded-none border-ink/30 bg-transparent px-3 text-[11px] font-medium tracking-[0.16em] text-ink uppercase hover:bg-ink hover:text-paper sm:w-auto"
      disabled={pending}
      onClick={() => {
        setFailed(false)
        start(async () => {
          const result = await refreshEdition()
          if (!result.ok) {
            setFailed(true)
            return
          }
          router.refresh()
        })
      }}
    >
      {pending ? "Atualizando…" : failed ? "Não atualizou" : "Atualizar edição"}
    </Button>
  )
}
