export function EditionSkeleton() {
  return (
    <div className="min-h-screen bg-paper text-ink" aria-busy="true" aria-live="polite">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <p className="text-[11px] tracking-[0.28em] text-brass uppercase">Boletim diário</p>
        <h1 className="font-serif text-6xl leading-none">Farol</h1>
        <p className="mt-3 text-sm text-ink-soft">Fechando a edição de hoje…</p>
        <div className="mt-8 space-y-3">
          <div className="h-4 w-2/3 animate-pulse bg-rule" />
          <div className="h-4 w-full animate-pulse bg-rule" />
          <div className="h-4 w-5/6 animate-pulse bg-rule" />
          <div className="h-4 w-4/6 animate-pulse bg-rule" />
        </div>
      </div>
    </div>
  )
}
