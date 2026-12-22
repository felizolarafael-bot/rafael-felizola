"use client"

import { Button } from "@/components/ui/button"

export default function EditionError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center bg-paper px-6 text-ink">
      <p className="text-[11px] tracking-[0.22em] text-brass uppercase">Farol</p>
      <h1 className="mt-3 font-serif text-4xl leading-tight">A edição não abriu.</h1>
      <p className="mt-4 text-sm leading-6 text-ink-soft">
        As fontes não responderam a tempo. Vale tentar de novo em alguns segundos.
      </p>
      <Button
        type="button"
        className="mt-6 w-fit rounded-none"
        onClick={() => reset()}
      >
        Tentar de novo
      </Button>
    </main>
  )
}
